"use server";

import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPlanLimits, PlanTier } from "@/lib/plans";
import { revalidatePath } from "next/cache";

export interface InvoiceItem {
  id: string;
  invoiceNumber: string;
  date: string;
  description: string;
  amount: number;
  currency: string;
  status: "PAID" | "PENDING" | "REFUNDED";
  downloadUrl?: string;
}

export async function getBillingOverview() {
  const session = await getServerSession(authOptions);
  if (!session?.user) throw new Error("Unauthorized");
  const userId = (session.user as any).id;

  const [user, eventTypeCount, teamCount, subscriptionPayments, paidBookings] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        plan: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.eventType.count({
      where: { userId, isActive: true },
    }),
    prisma.team.count({
      where: { ownerId: userId },
    }),
    prisma.subscriptionPayment.findMany({
      where: { userId, status: "PAID" },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.booking.findMany({
      where: {
        eventType: { userId },
        paymentStatus: "PAID",
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        eventType: {
          select: { title: true, price: true, currency: true },
        },
      },
    }),
  ]);

  if (!user) throw new Error("User not found");

  const plan = (user.plan || "FREE") as PlanTier;
  const limits = getPlanLimits(plan);

  const latestSub = subscriptionPayments[0];
  const nextRenewal = latestSub?.periodEnd
    ? new Date(latestSub.periodEnd).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : plan === "FREE"
    ? "No active paid renewal (Free tier)"
    : "Next billing cycle";

  // Build ledger-backed invoices from persisted SubscriptionPayment & paid Bookings
  const invoices: InvoiceItem[] = [];

  for (const sub of subscriptionPayments) {
    const planLabel = getPlanLimits(sub.plan).name;
    invoices.push({
      id: sub.id,
      invoiceNumber: sub.invoiceNumber,
      date: sub.createdAt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      description: `CalMeet ${planLabel} Plan (${sub.billingCycle === "ANNUAL" ? "Annual" : "Monthly"})`,
      amount: sub.amount,
      currency: sub.currency,
      status: "PAID",
    });
  }

  for (const b of paidBookings) {
    if (b.eventType.price) {
      invoices.push({
        id: `inv_book_${b.id}`,
        invoiceNumber: `INV-BK-${b.id.substring(0, 6).toUpperCase()}`,
        date: b.createdAt.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        description: `Paid Booking: ${b.eventType.title} with ${b.guestName}`,
        amount: b.eventType.price,
        currency: b.eventType.currency || "INR",
        status: "PAID",
      });
    }
  }

  return {
    plan,
    planDetails: limits,
    status: "Active",
    nextRenewal,
    usage: {
      activeEventTypes: eventTypeCount,
      maxActiveEventTypes: limits.maxActiveEventTypes,
      ownedTeams: teamCount,
      maxTeams: limits.maxTeams,
    },
    invoices,
  };
}

export async function cancelSubscription(reason = "User requested cancellation") {
  const session = await getServerSession(authOptions);
  if (!session?.user) throw new Error("Unauthorized");
  const userId = (session.user as any).id;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, plan: true, email: true },
  });

  if (!user) throw new Error("User not found");

  if (user.plan === "FREE") {
    return { success: false, error: "Your account is already on the Free plan." };
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      plan: "FREE",
      hideWatermark: false,
    },
  });

  console.log(`[BILLING] User ${user.email} (${userId}) cancelled subscription. Reason: ${reason}`);

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard");
  return {
    success: true,
    message: "Your subscription has been cancelled. Your account has transitioned to the Free tier.",
  };
}

export async function getInvoiceHtml(invoiceNumber: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user) throw new Error("Unauthorized");
  const userId = (session.user as any).id;

  // Look up real invoice in SubscriptionPayment or Booking
  const subRecord = await prisma.subscriptionPayment.findFirst({
    where: { userId, invoiceNumber },
  });

  let description = "CalMeet Scheduling Service";
  let amountDisplay = "₹0";
  let dateDisplay = new Date().toLocaleDateString("en-US");
  let paymentRef = "—";
  let statusBadge = "PAID";

  if (subRecord) {
    const planLabel = getPlanLimits(subRecord.plan).name;
    description = `CalMeet ${planLabel} Plan (${subRecord.billingCycle === "ANNUAL" ? "Annual" : "Monthly"})`;
    amountDisplay = `${subRecord.currency} ${subRecord.amount.toLocaleString()}`;
    dateDisplay = subRecord.createdAt.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    paymentRef = subRecord.paymentId || subRecord.orderId;
    statusBadge = subRecord.status;
  } else if (invoiceNumber.startsWith("INV-BK-")) {
    const prefix = invoiceNumber.replace("INV-BK-", "").toLowerCase();
    const bookings = await prisma.booking.findMany({
      where: { eventType: { userId }, paymentStatus: "PAID" },
      include: { eventType: true },
      take: 30,
    });
    const matched = bookings.find((b) => b.id.toLowerCase().startsWith(prefix));
    if (matched) {
      description = `Paid Booking: ${matched.eventType.title} (${matched.guestName})`;
      amountDisplay = `${matched.eventType.currency || "INR"} ${matched.eventType.price || 0}`;
      dateDisplay = matched.createdAt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      paymentRef = matched.razorpayPaymentId || matched.razorpayOrderId || matched.id;
    }
  }

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Invoice ${invoiceNumber}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 40px; color: #111; max-width: 650px; margin: 0 auto; }
          .header { border-bottom: 2px solid #eee; padding-bottom: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; }
          .logo { font-size: 24px; font-weight: bold; }
          .badge { background: #dcfce7; color: #15803d; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: bold; }
          .item { display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #f3f4f6; }
          .total { display: flex; justify-content: space-between; padding: 16px 0; font-size: 18px; font-weight: bold; border-top: 2px solid #111; margin-top: 20px; }
          .footer { font-size: 11px; color: #9ca3af; margin-top: 40px; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="logo">CalMeet Inc.</div>
            <p style="font-size: 12px; color: #6b7280; margin: 4px 0;">Official Tax Invoice & Receipt</p>
          </div>
          <div>
            <span class="badge">${statusBadge}</span>
          </div>
        </div>
        <p><strong>Invoice Number:</strong> ${invoiceNumber}</p>
        <p><strong>Payment Reference:</strong> ${paymentRef}</p>
        <p><strong>Customer:</strong> ${session.user.name || "Customer"} (${session.user.email})</p>
        <p><strong>Date:</strong> ${dateDisplay}</p>
        <div style="margin-top: 30px;">
          <div class="item">
            <span>${description}</span>
            <span>${amountDisplay}</span>
          </div>
          <div class="item">
            <span>Platform Service Fee</span>
            <span>0</span>
          </div>
          <div class="total">
            <span>Total Paid</span>
            <span>${amountDisplay}</span>
          </div>
        </div>
        <div class="footer">
          Thank you for trusting CalMeet for your scheduling infrastructure.<br/>
          CalMeet Inc. • https://calmeet.app • support@calmeet.app
        </div>
      </body>
    </html>
  `;
}
