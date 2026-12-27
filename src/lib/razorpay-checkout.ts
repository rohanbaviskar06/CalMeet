"use client";

import {
  createPlanUpgradeOrder,
  verifyAndUpgradePlan,
  completeTestPlanUpgrade,
  PlanType,
} from "@/app/actions/plan";

declare global {
  interface Window {
    Razorpay: any;
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * Initiates a verified subscription plan upgrade checkout via Razorpay.
 * Falls back to signed test-key verification only when running on test/sandbox credentials.
 */
export async function startPlanUpgradeCheckout(params: {
  plan: PlanType;
  billingCycle?: "MONTHLY" | "ANNUAL";
  userEmail?: string | null;
  userName?: string | null;
  onSuccess: () => void;
  onError: (msg: string) => void;
  onInfo?: (msg: string) => void;
}) {
  const { plan, billingCycle = "MONTHLY", userEmail, userName, onSuccess, onError, onInfo } = params;

  try {
    const orderRes = await createPlanUpgradeOrder(plan, billingCycle);
    if (!orderRes.success || !orderRes.orderId) {
      onError(orderRes.error || "Failed to initialize checkout order.");
      return;
    }

    // If local/test Razorpay credentials are active, verify directly via signed test flow
    if (orderRes.testMode) {
      onInfo?.("Test mode active: verifying signed Razorpay subscription checkout...");
      const testRes = await completeTestPlanUpgrade({
        plan,
        orderId: orderRes.orderId,
        billingCycle,
      });
      if (testRes.success) {
        onSuccess();
      } else {
        onError("Test subscription verification failed.");
      }
      return;
    }

    const loaded = await loadRazorpayCheckoutScript();
    if (!loaded || !window.Razorpay) {
      onError("Could not load Razorpay checkout SDK. Please disable ad-blockers or try again.");
      return;
    }

    const rzp = new window.Razorpay({
      key: orderRes.keyId,
      amount: Math.round((orderRes.amount || 0) * 100),
      currency: orderRes.currency || "INR",
      name: "CalMeet",
      description: `CalMeet ${orderRes.planName} Plan (${billingCycle})`,
      order_id: orderRes.orderId,
      handler: async (response: any) => {
        try {
          const verifyRes = await verifyAndUpgradePlan({
            plan,
            orderId: response.razorpay_order_id || orderRes.orderId!,
            paymentId: response.razorpay_payment_id,
            signature: response.razorpay_signature,
            billingCycle,
          });
          if (verifyRes.success) {
            onSuccess();
          } else {
            onError("Payment verification failed.");
          }
        } catch (err: any) {
          onError(err?.message || "Payment verification failed.");
        }
      },
      prefill: {
        name: userName || "",
        email: userEmail || "",
      },
      theme: {
        color: "#18181b",
      },
    });

    rzp.on("payment.failed", (resp: any) => {
      onError(resp?.error?.description || "Payment was declined.");
    });

    rzp.open();
  } catch (err: any) {
    onError(err?.message || "Upgrade checkout failed.");
  }
}
