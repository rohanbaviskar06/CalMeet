import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { encryptCredentials, decryptCredentials } from "../src/lib/crypto.ts";
import { generatePreMeetingBrief, parseAiBrief } from "../src/lib/ai-brief.ts";
import { getPlanLimits, PLAN_LIMITS } from "../src/lib/plans.ts";
import { getAppUrl, CANONICAL_DOMAIN } from "../src/lib/url.ts";
import { generateZonedSlotsForDate } from "../src/lib/timezone.ts";

test("YC P3: Credential envelope encryption round-trip & legacy JSON fallback", () => {
  const secretPayload = {
    keyId: "rzp_live_123456",
    keySecret: "super_secret_razorpay_key_xyz",
    webhookUrl: "https://hooks.slack.com/services/T000/B000/XXXX",
  };

  const encrypted = encryptCredentials(secretPayload);
  assert.equal(encrypted.startsWith("enc:v1:"), true);
  assert.equal(encrypted.includes("super_secret_razorpay_key_xyz"), false);

  const decrypted = decryptCredentials(encrypted);
  assert.deepEqual(decrypted, secretPayload);

  // Legacy plaintext JSON string still decrypts transparently
  const legacy = JSON.stringify({ keyId: "old_key" });
  assert.deepEqual(decryptCredentials(legacy), { keyId: "old_key" });
});

test("YC P2: AI Pre-Meeting Brief & Lead Qualification scoring", async () => {
  const highIntent = await generatePreMeetingBrief({
    guestName: "Alex CTO",
    guestEmail: "alex@acme-enterprise.io",
    eventTitle: "Enterprise Sales Demo",
    duration: 30,
    notes: "We need team round-robin scheduling for 25 reps ASAP this week with budget approved.",
    requiresPayment: true,
    price: 2500,
    currency: "INR",
    utmSource: "producthunt",
  });

  assert.equal(highIntent.intentTag, "Paid Consultation");
  assert.equal(highIntent.urgency, "High");
  assert.ok(highIntent.leadScore >= 85);
  assert.equal(highIntent.companyDomain, "acme-enterprise.io");
  assert.equal(highIntent.suggestedAgenda.length, 3);

  const roundTripped = parseAiBrief(JSON.stringify(highIntent));
  assert.equal(roundTripped?.leadScore, highIntent.leadScore);

  const freeEmailLead = await generatePreMeetingBrief({
    guestName: "Sam",
    guestEmail: "sam@gmail.com",
    eventTitle: "Quick Chat",
    duration: 15,
    notes: "",
  });

  assert.equal(freeEmailLead.companyDomain, null);
  assert.ok(freeEmailLead.leadScore < highIntent.leadScore);
});

test("YC P0: Plan single source of truth consistency across pricing UI and backend limits", () => {
  assert.equal(getPlanLimits("FREE").maxActiveEventTypes, 1);
  assert.equal(getPlanLimits("FREE").allowPaidBookings, false);
  assert.equal(getPlanLimits("PRO").allowPaidBookings, true);
  assert.equal(getPlanLimits("PRO").allowRoundRobin, true);

  const pricingPage = fs.readFileSync(
    path.join(process.cwd(), "src/app/pricing/page.tsx"),
    "utf8"
  );
  const pricingModal = fs.readFileSync(
    path.join(process.cwd(), "src/components/dashboard/pricing-modal.tsx"),
    "utf8"
  );

  assert.ok(pricingPage.includes("PLAN_LIMITS"), "pricing/page.tsx must import PLAN_LIMITS");
  assert.ok(pricingModal.includes("PLAN_LIMITS"), "pricing-modal.tsx must import PLAN_LIMITS");
  assert.ok(
    pricingModal.includes("startPlanUpgradeCheckout"),
    "pricing-modal.tsx must invoke real payment upgrade checkout"
  );
  assert.equal(
    !pricingPage.includes("Accept Payments (Razorpay)\",\n    ]"),
    true
  );
});

test("YC P0: Canonical URL helper & removal of stale domains", () => {
  assert.equal(CANONICAL_DOMAIN, "calmeet.app");
  const url = getAppUrl();
  assert.equal(url.includes("cal-meet.vercel.app"), false);

  const terms = fs.readFileSync(path.join(process.cwd(), "src/app/terms/page.tsx"), "utf8");
  const apiEventTypes = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/v1/event-types/route.ts"),
    "utf8"
  );

  assert.equal(terms.includes("cal-meet.vercel.app"), false);
  assert.equal(apiEventTypes.includes("cal-meet.vercel.app"), false);
});

test("YC P0: Public slot generation excludes date overrides and out-of-office ranges", () => {
  const monday = new Date("2026-08-03T12:00:00Z"); // Monday 2026-08-03
  const avail = [{ dayOfWeek: 1, startTime: "09:00", endTime: "12:00" }];

  // Override marking 2026-08-03 unavailable
  const blockedByOverride = generateZonedSlotsForDate({
    targetDate: monday,
    hostTimezone: "UTC",
    guestTimezone: "UTC",
    availabilities: avail,
    duration: 30,
    now: new Date("2026-08-01T00:00:00Z"),
    overrides: [{ date: "2026-08-03", isUnavailable: true }],
  });
  assert.equal(blockedByOverride.length, 0);

  // Out of office covering 2026-08-01 .. 2026-08-05
  const blockedByOoo = generateZonedSlotsForDate({
    targetDate: monday,
    hostTimezone: "UTC",
    guestTimezone: "UTC",
    availabilities: avail,
    duration: 30,
    now: new Date("2026-08-01T00:00:00Z"),
    outOfOffice: { enabled: true, start: "2026-08-01", end: "2026-08-05" },
  });
  assert.equal(blockedByOoo.length, 0);

  // Custom override narrow hours 10:00 - 11:00
  const customOverride = generateZonedSlotsForDate({
    targetDate: monday,
    hostTimezone: "UTC",
    guestTimezone: "UTC",
    availabilities: avail,
    duration: 30,
    now: new Date("2026-08-01T00:00:00Z"),
    overrides: [{ date: "2026-08-03", isUnavailable: false, startTime: "10:00", endTime: "11:00" }],
  });
  assert.equal(customOverride.length, 2);
  assert.equal(customOverride[0].timeStr, "10:00");
  assert.equal(customOverride[1].timeStr, "10:30");
});
