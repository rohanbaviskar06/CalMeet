"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { createEventType, updateEventType } from "@/app/actions/event-types";
import { toast } from "sonner";
import { Loader2, CreditCard, Users, Sparkles } from "lucide-react";
import { RichTextEditor } from "./rich-text-editor";
import { usePricingModal } from "@/components/dashboard/pricing-modal";

interface EventTypeFormProps {
  initialData?: any;
  userPlan?: string;
  teams?: { id: string; name: string }[];
}

export function EventTypeForm({
  initialData,
  userPlan = "FREE",
  teams = [],
}: EventTypeFormProps) {
  const cleanDescription =
    initialData?.description?.replace(/<!-- PAYMENT_LINK: (.*?) -->/, "") || "";

  const router = useRouter();
  const { openPricingModal } = usePricingModal();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [description, setDescription] = useState(cleanDescription || initialData?.description || "");
  const [requiresPayment, setRequiresPayment] = useState(Boolean(initialData?.requiresPayment));
  const [price, setPrice] = useState<string>(initialData?.price ? String(initialData.price) : "500");
  const [currency, setCurrency] = useState<string>(initialData?.currency || "INR");
  const [schedulingType, setSchedulingType] = useState<"PERSONAL" | "ROUND_ROBIN" | "COLLECTIVE">(
    initialData?.schedulingType || "PERSONAL"
  );
  const [teamId, setTeamId] = useState<string>(initialData?.teamId || (teams[0]?.id ?? ""));

  const isFreePlan = userPlan === "FREE";

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSubmitting(true);

    const formData = new FormData(e.currentTarget);
    const parsedPrice = requiresPayment ? parseFloat(price) : null;

    if (requiresPayment && (!parsedPrice || parsedPrice <= 0)) {
      toast.error("Please enter a valid positive consultation price.");
      setIsSubmitting(false);
      return;
    }

    const data = {
      title: formData.get("title") as string,
      slug: (formData.get("slug") as string) || undefined,
      description,
      duration: parseInt(formData.get("duration") as string, 10),
      videoCallProvider: formData.get("videoCallProvider") as string,
      requiresPayment,
      price: parsedPrice,
      currency,
      schedulingType,
      teamId: schedulingType !== "PERSONAL" ? teamId : null,
    };

    try {
      if (initialData) {
        await updateEventType(initialData.id, data);
        toast.success("Event type updated!");
      } else {
        await createEventType(data);
        toast.success("Event type created!");
      }
      router.push("/dashboard/event-types");
      router.refresh();
    } catch (error: any) {
      toast.error(error?.message || (initialData ? "Failed to update event type" : "Failed to create event type"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{initialData ? "Edit Event Type" : "Event Details"}</CardTitle>
        <CardDescription>
          {initialData
            ? "Modify your existing meeting type, pricing, and team routing."
            : "Configure how this meeting type will appear, route, and collect payments."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <label className="text-sm font-medium">Title *</label>
            <input
              name="title"
              type="text"
              defaultValue={initialData?.title}
              placeholder="e.g. 30 Min Strategy & Paid Consultation"
              className="w-full px-4 py-2 rounded-lg border bg-background focus:ring-2 focus:ring-primary/20 outline-none transition-all"
              required
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Custom URL (Optional)</label>
            <div className="flex items-center">
              <span className="px-3 py-2 bg-muted text-muted-foreground border border-r-0 rounded-l-lg text-sm select-none">
                calmeet.app/you/
              </span>
              <input
                name="slug"
                type="text"
                defaultValue={initialData?.slug}
                placeholder="e.g. 30min"
                className="w-full px-4 py-2 rounded-r-lg border bg-background focus:ring-2 focus:ring-primary/20 outline-none transition-all"
              />
            </div>
            <p className="text-xs text-muted-foreground">Leave empty to auto-generate from the title.</p>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Description</label>
            <RichTextEditor
              content={description}
              onChange={setDescription}
              placeholder="What is this meeting about? Guests can add prep notes during booking for AI briefs."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Duration (minutes) *</label>
              <select
                name="duration"
                defaultValue={initialData?.duration || "30"}
                className="w-full px-4 py-2 rounded-lg border bg-background focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                required
              >
                <option value="15">15 mins</option>
                <option value="30">30 mins</option>
                <option value="45">45 mins</option>
                <option value="60">60 mins</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Location / Video Call *</label>
              <select
                name="videoCallProvider"
                defaultValue={initialData?.videoCallProvider || "CALMEET"}
                className="w-full px-4 py-2 rounded-lg border bg-background focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                required
              >
                <option value="CALMEET">CalMeet Video Room (Built-in)</option>
                <option value="GOOGLE_MEET">Google Meet</option>
                <option value="ZOOM">Zoom Meeting</option>
              </select>
            </div>
          </div>

          {/* Team Round-Robin / Collective Scheduling */}
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/30 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold">Scheduling Mode</span>
              </div>
              {isFreePlan && (
                <button
                  type="button"
                  onClick={openPricingModal}
                  className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" /> Upgrade for Team Routing
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={schedulingType}
                onChange={(e) => setSchedulingType(e.target.value as any)}
                className="w-full px-3 py-2 text-xs rounded-lg border bg-background"
              >
                <option value="PERSONAL">Personal (1-on-1 Host)</option>
                <option value="ROUND_ROBIN" disabled={isFreePlan || teams.length === 0}>
                  Team Round-Robin (Load Balanced){teams.length === 0 ? " — Create a team first" : ""}
                </option>
                <option value="COLLECTIVE" disabled={isFreePlan || teams.length === 0}>
                  Team Collective (All Members Free){teams.length === 0 ? " — Create a team first" : ""}
                </option>
              </select>

              {schedulingType !== "PERSONAL" && teams.length > 0 && (
                <select
                  value={teamId}
                  onChange={(e) => setTeamId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-background"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      Team: {t.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Round-Robin automatically picks the available team member with the fewest recent bookings. Collective checks mutual availability across all team members.
            </p>
          </div>

          {/* Paid Consultation Monetization */}
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/30 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-emerald-500" />
                  <span className="text-sm font-semibold">Require Upfront Payment (Razorpay)</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Collect UPI, Card, or NetBanking payment before confirming a booking slot.
                </p>
              </div>
              <Switch
                checked={requiresPayment}
                onCheckedChange={(checked) => {
                  if (checked && isFreePlan) {
                    toast.error("Paid bookings require a Teams (Pro) plan or higher.");
                    openPricingModal();
                    return;
                  }
                  setRequiresPayment(checked);
                }}
              />
            </div>

            {requiresPayment && (
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Consultation Fee *</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border bg-background"
                    required={requiresPayment}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Currency</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border bg-background"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-4 pt-4">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => router.back()}
            >
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {initialData ? "Save Changes" : "Create Event Type"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
