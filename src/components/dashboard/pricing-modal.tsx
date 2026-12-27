"use client";

import React, { createContext, useContext, useState, useTransition } from "react";
import { X, Check, Sparkles, Loader2, ArrowRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { setUserPlan, PlanType } from "@/app/actions/plan";
import { PLAN_LIMITS } from "@/lib/plans";
import { startPlanUpgradeCheckout } from "@/lib/razorpay-checkout";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";

interface PricingModalContextType {
  isOpen: boolean;
  openPricingModal: () => void;
  closePricingModal: () => void;
}

const PricingModalContext = createContext<PricingModalContextType | undefined>(undefined);

export function usePricingModal() {
  const context = useContext(PricingModalContext);
  if (!context) {
    throw new Error("usePricingModal must be used within a PricingModalProvider");
  }
  return context;
}

export function PricingModalProvider({
  children,
  currentPlan = "FREE",
}: {
  children: React.ReactNode;
  currentPlan?: string;
}) {
  const { data: session } = useSession();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const openPricingModal = () => setIsOpen(true);
  const closePricingModal = () => setIsOpen(false);

  const handleSelectPlan = async (targetPlan: PlanType) => {
    if (targetPlan === "ENTERPRISE") {
      setIsOpen(false);
      router.push("/support?topic=enterprise-sales");
      return;
    }

    startTransition(async () => {
      if (targetPlan === "FREE") {
        try {
          const res = await setUserPlan("FREE");
          if (res.success) {
            toast.success("Switched to Free plan.");
            setIsOpen(false);
            window.location.reload();
          }
        } catch (err: any) {
          toast.error(err.message || "Failed to downgrade plan.");
        }
        return;
      }

      await startPlanUpgradeCheckout({
        plan: targetPlan,
        billingCycle: "MONTHLY",
        userEmail: session?.user?.email,
        userName: session?.user?.name,
        onInfo: (msg) => toast.info(msg),
        onSuccess: () => {
          toast.success(`Subscribed to ${PLAN_LIMITS[targetPlan].name} plan!`);
          setIsOpen(false);
          window.location.reload();
        },
        onError: (msg) => toast.error(msg),
      });
    });
  };

  const modalPlans = [
    {
      id: "FREE" as PlanType,
      name: PLAN_LIMITS.FREE.name,
      price: "$0",
      suffix: "/ forever",
      desc: PLAN_LIMITS.FREE.tagline,
      features: PLAN_LIMITS.FREE.features,
      buttonLabel: "Select Free",
      isPopular: false,
    },
    {
      id: "PRO" as PlanType,
      name: PLAN_LIMITS.PRO.name,
      price: `$${PLAN_LIMITS.PRO.priceAnnualUSD}`,
      suffix: `/ user / mo (₹${PLAN_LIMITS.PRO.priceMonthlyINR}/mo)`,
      desc: PLAN_LIMITS.PRO.tagline,
      features: PLAN_LIMITS.PRO.features,
      buttonLabel: "Upgrade to Teams",
      isPopular: true,
    },
    {
      id: "ORGANIZATION" as PlanType,
      name: PLAN_LIMITS.ORGANIZATION.name,
      price: `$${PLAN_LIMITS.ORGANIZATION.priceAnnualUSD}`,
      suffix: `/ user / mo (₹${PLAN_LIMITS.ORGANIZATION.priceMonthlyINR}/mo)`,
      desc: PLAN_LIMITS.ORGANIZATION.tagline,
      features: PLAN_LIMITS.ORGANIZATION.features,
      buttonLabel: "Upgrade to Organizations",
      isPopular: false,
    },
    {
      id: "ENTERPRISE" as PlanType,
      name: PLAN_LIMITS.ENTERPRISE.name,
      price: "Custom",
      suffix: "tailored quote",
      desc: PLAN_LIMITS.ENTERPRISE.tagline,
      features: PLAN_LIMITS.ENTERPRISE.features,
      buttonLabel: "Contact Enterprise Sales",
      isPopular: false,
    },
  ];

  return (
    <PricingModalContext.Provider value={{ isOpen, openPricingModal, closePricingModal }}>
      {children}

      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closePricingModal}
              className="absolute inset-0 bg-background/60 backdrop-blur-md dark:bg-black/75"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ type: "spring", duration: 0.45 }}
              className="relative w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-3xl border border-zinc-200/90 bg-white p-6 shadow-2xl backdrop-blur-2xl dark:border-zinc-800 dark:bg-zinc-950 md:p-8"
            >
              <button
                onClick={closePricingModal}
                aria-label="Close modal"
                className="absolute right-4 top-4 rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-all cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="text-center mb-8">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/20 px-3 py-1 text-xs font-bold text-primary mb-3">
                  <Sparkles className="h-3 w-3" /> Compare CalMeet Plans
                </div>
                <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight text-foreground">
                  Upgrade your scheduling power
                </h2>
                <p className="mt-1.5 text-xs md:text-sm text-muted-foreground max-w-xl mx-auto">
                  Unlock paid consultations, round-robin team routing, automated workflows, AI pre-meeting briefs, and white-label branding.
                </p>
              </div>

              <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
                {modalPlans.map((plan) => {
                  const isCurrent = currentPlan === plan.id;
                  return (
                    <div
                      key={plan.id}
                      className={cn(
                        "flex flex-col rounded-2xl border p-5 transition-all relative overflow-hidden",
                        plan.isPopular
                          ? "border-primary shadow-lg bg-primary/[0.02] dark:bg-primary/[0.04] ring-1 ring-primary/30"
                          : "border-border bg-card/60",
                        isCurrent && "ring-2 ring-emerald-500/50 border-emerald-500/40"
                      )}
                    >
                      {plan.isPopular && (
                        <div className="absolute top-0 right-0 bg-primary text-primary-foreground text-[8px] font-extrabold px-2.5 py-0.5 rounded-bl-lg uppercase tracking-wide">
                          Popular
                        </div>
                      )}
                      {isCurrent && (
                        <div className="absolute top-0 left-0 bg-emerald-500 text-white text-[8px] font-extrabold px-2.5 py-0.5 rounded-br-lg uppercase tracking-wide">
                          Active Plan
                        </div>
                      )}

                      <div className="pt-2">
                        <h3 className="text-base font-bold text-foreground">{plan.name}</h3>
                        <div className="mt-2 flex items-baseline flex-wrap gap-x-1">
                          <span className="text-2xl font-extrabold text-foreground">{plan.price}</span>
                          <span className="text-[10px] text-muted-foreground">{plan.suffix}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground min-h-[30px]">{plan.desc}</p>
                      </div>

                      <div className="w-full h-px bg-border/60 my-4" />

                      <ul className="space-y-2 flex-1 text-[11px]">
                        {plan.features.map((feat, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <Check className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                            <span className="text-muted-foreground">{feat}</span>
                          </li>
                        ))}
                      </ul>

                      <Button
                        size="sm"
                        variant={isCurrent ? "outline" : plan.isPopular ? "default" : "outline"}
                        disabled={isPending || isCurrent}
                        onClick={() => handleSelectPlan(plan.id)}
                        className={cn(
                          "w-full mt-5 h-9 text-xs font-bold rounded-xl cursor-pointer",
                          isCurrent && "border-emerald-500/40 text-emerald-600 dark:text-emerald-400 pointer-events-none"
                        )}
                      >
                        {isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin mx-auto" />
                        ) : isCurrent ? (
                          "Current Plan"
                        ) : (
                          plan.buttonLabel
                        )}
                      </Button>
                    </div>
                  );
                })}
              </div>

              <div className="mt-6 pt-4 border-t border-border/60 text-center text-[11px] text-muted-foreground flex flex-col sm:flex-row items-center justify-between gap-2">
                <span>Want to see full feature comparison matrix?</span>
                <Link
                  href="/pricing"
                  target="_blank"
                  className="text-primary hover:underline font-semibold inline-flex items-center gap-1"
                >
                  View full pricing table <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </PricingModalContext.Provider>
  );
}
