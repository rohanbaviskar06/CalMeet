"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { isUserAdmin } from "@/app/actions/admin";
import { getPlanLimits, PlanTier } from "@/lib/plans";
import crypto from "crypto";

export type PlanType = PlanTier;

const DEV_TEST_RAZORPAY_SECRET = "calmeet_local_dev_test_secret_key";

function resolvePlanRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
  const isPlaceholder =
    !keyId ||
    !keySecret ||
    keyId.includes("your_razorpay") ||
    keyId.includes("rzp_test_your") ||
    keySecret.includes("your_razorpay");

  return {
    keyId: isPlaceholder ? "rzp_test_calmeet_local" : keyId,
    keySecret: isPlaceholder
      ? process.env.NODE_ENV !== "production"
        ? DEV_TEST_RAZORPAY_SECRET
        : ""
      : keySecret,
    isLiveConfigured: !isPlaceholder,
    isTestMode: isPlaceholder || keyId.startsWith("rzp_test_"),
  };
}

export async function setUserPlan(plan: PlanType) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }

  // Self-service downgrades are allowed
  if (plan === "FREE") {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { plan: "FREE" },
    });
    revalidatePaths();
    return { success: true, plan: "FREE" };
  }

  // Admins can change plans without payment
  if (isUserAdmin(session.user.email)) {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { plan },
    });
    revalidatePaths();
    return { success: true, plan };
  }

  throw new Error("Paid plan upgrades require verified payment. Please complete checkout.");
}

/**
 * Creates a Razorpay subscription/upgrade order and writes a PENDING SubscriptionPayment ledger record.
 */
export async function createPlanUpgradeOrder(
  plan: PlanType,
  billingCycle: "MONTHLY" | "ANNUAL" = "MONTHLY"
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  if (plan === "FREE") {
    return { success: false, error: "Free plan does not require a payment order." };
  }

  const limits = getPlanLimits(plan);
  const amountINR =
    billingCycle === "ANNUAL" ? limits.priceAnnualINR * 12 : limits.priceMonthlyINR;

  if (amountINR <= 0) {
    return { success: false, error: "Selected plan requires custom enterprise billing." };
  }

  const creds = resolvePlanRazorpayCredentials();
  if (!creds.keySecret) {
    return {
      success: false,
      error: "Payment gateway credentials are not configured on the server.",
    };
  }

  const userId = session.user.id;
  let orderId = `order_sub_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;

  if (creds.isLiveConfigured) {
    try {
      const Razorpay = (await import("razorpay")).default;
      const rzp = new Razorpay({ key_id: creds.keyId, key_secret: creds.keySecret });
      const rzpOrder = await rzp.orders.create({
        amount: Math.round(amountINR * 100),
        currency: "INR",
        receipt: `sub_${userId.slice(0, 8)}_${Date.now().toString(36)}`,
        notes: {
          userId,
          plan,
          billingCycle,
        },
      });
      if (rzpOrder?.id) {
        orderId = rzpOrder.id;
      }
    } catch (err: any) {
      console.warn("Razorpay live order creation warning:", err?.message);
      if (process.env.NODE_ENV === "production") {
        return { success: false, error: "Failed to initialize Razorpay checkout order." };
      }
    }
  }

  const now = new Date();
  const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
  const invoiceNumber = `INV-${yearMonth}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  await prisma.subscriptionPayment.create({
    data: {
      userId,
      plan,
      billingCycle,
      amount: amountINR,
      currency: "INR",
      orderId,
      invoiceNumber,
      status: "PENDING",
      periodStart: now,
      periodEnd: new Date(
        now.getFullYear(),
        billingCycle === "ANNUAL" ? now.getMonth() + 12 : now.getMonth() + 1,
        now.getDate()
      ),
    },
  });

  return {
    success: true,
    orderId,
    amount: amountINR,
    currency: "INR",
    keyId: creds.keyId,
    testMode: creds.isTestMode,
    planName: limits.name,
  };
}

/**
 * Simulates a signed Razorpay checkout confirmation strictly in non-production / test-key mode.
 */
export async function completeTestPlanUpgrade(data: {
  plan: PlanType;
  orderId: string;
  billingCycle?: "MONTHLY" | "ANNUAL";
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }

  const creds = resolvePlanRazorpayCredentials();
  if (process.env.NODE_ENV === "production" && !creds.isTestMode) {
    throw new Error("Test payment simulation is disabled in live production mode.");
  }

  const paymentId = `pay_test_${crypto.randomBytes(6).toString("hex")}`;
  const signature = crypto
    .createHmac("sha256", creds.keySecret)
    .update(`${data.orderId}|${paymentId}`)
    .digest("hex");

  return verifyAndUpgradePlan({
    plan: data.plan,
    orderId: data.orderId,
    paymentId,
    signature,
    billingCycle: data.billingCycle,
  });
}

export async function verifyAndUpgradePlan(data: {
  plan: PlanType;
  orderId: string;
  paymentId: string;
  signature: string;
  billingCycle?: "MONTHLY" | "ANNUAL";
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }

  const creds = resolvePlanRazorpayCredentials();
  if (!creds.keySecret) {
    throw new Error("Payment gateway configuration missing on server.");
  }

  const expectedSignature = crypto
    .createHmac("sha256", creds.keySecret)
    .update(`${data.orderId}|${data.paymentId}`)
    .digest("hex");

  if (expectedSignature !== data.signature) {
    throw new Error("Payment signature verification failed. Upgrade denied.");
  }

  const limits = getPlanLimits(data.plan);
  const now = new Date();
  const billingCycle = data.billingCycle || "MONTHLY";
  const amount =
    billingCycle === "ANNUAL" ? limits.priceAnnualINR * 12 : limits.priceMonthlyINR;

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: session.user.id },
      data: { plan: data.plan },
    });

    const existingOrder = await tx.subscriptionPayment.findUnique({
      where: { orderId: data.orderId },
    });

    if (existingOrder) {
      await tx.subscriptionPayment.update({
        where: { id: existingOrder.id },
        data: {
          paymentId: data.paymentId,
          signature: data.signature,
          status: "PAID",
        },
      });
    } else {
      const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
      const invoiceNumber = `INV-${yearMonth}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      await tx.subscriptionPayment.create({
        data: {
          userId: session.user.id,
          plan: data.plan,
          billingCycle,
          amount,
          currency: "INR",
          orderId: data.orderId,
          paymentId: data.paymentId,
          signature: data.signature,
          invoiceNumber,
          status: "PAID",
          periodStart: now,
          periodEnd: new Date(
            now.getFullYear(),
            billingCycle === "ANNUAL" ? now.getMonth() + 12 : now.getMonth() + 1,
            now.getDate()
          ),
        },
      });
    }
  });

  revalidatePaths();
  return { success: true, plan: data.plan };
}

export async function downgradeToFree() {
  return setUserPlan("FREE");
}

function revalidatePaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/workflows");
  revalidatePath("/dashboard/routing");
  revalidatePath("/dashboard/analytics");
  revalidatePath("/dashboard/team");
  revalidatePath("/dashboard/event-types");
}
