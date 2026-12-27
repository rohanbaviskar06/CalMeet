import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding CalMeet YC demo & evaluation workspace...");

  const hashedPassword = await bcrypt.hash("CalMeetDemo!2026", 10);

  // 1. Create or update Demo Founder (Teams / PRO Tier)
  const founder = await prisma.user.upsert({
    where: { email: "founder@calmeet.app" },
    update: {
      name: "Rohan Founder",
      username: "rohan-founder",
      plan: "PRO",
      timezone: "Asia/Kolkata",
      completedOnboarding: true,
      bio: "Founder at CalMeet. Book a product demo, YC office hours, or paid advisory session.",
    },
    create: {
      email: "founder@calmeet.app",
      name: "Rohan Founder",
      username: "rohan-founder",
      password: hashedPassword,
      plan: "PRO",
      timezone: "Asia/Kolkata",
      completedOnboarding: true,
      bio: "Founder at CalMeet. Book a product demo, YC office hours, or paid advisory session.",
    },
  });

  // 2. Availability (Mon-Fri, 09:00-18:00)
  await prisma.availability.deleteMany({ where: { userId: founder.id } });
  await prisma.availability.createMany({
    data: [1, 2, 3, 4, 5].map((dayOfWeek) => ({
      userId: founder.id,
      dayOfWeek,
      startTime: "09:00",
      endTime: "18:00",
    })),
  });

  // 3. Create Team & Membership
  const existingTeam = await prisma.team.findFirst({
    where: { ownerId: founder.id, name: "CalMeet GTM Team" },
  });

  const team =
    existingTeam ||
    (await prisma.team.create({
      data: {
        name: "CalMeet GTM Team",
        ownerId: founder.id,
        members: {
          create: {
            userId: founder.id,
            role: "OWNER",
          },
        },
      },
    }));

  // 4. Event Types (Free Demo + Paid Advisory + Round-Robin Team)
  const demoEvent = await prisma.eventType.upsert({
    where: { userId_slug: { userId: founder.id, slug: "yc-demo" } },
    update: { isActive: true, schedulingType: "PERSONAL" },
    create: {
      userId: founder.id,
      title: "15 Min Product Demo",
      slug: "yc-demo",
      duration: 15,
      videoCallProvider: "CALMEET",
      description: "Live walkthrough of CalMeet AI briefs, paid consultations, and team routing.",
      isActive: true,
      views: 42,
    },
  });

  await prisma.eventType.upsert({
    where: { userId_slug: { userId: founder.id, slug: "architecture-review" } },
    update: { requiresPayment: true, price: 1999, currency: "INR", isActive: true },
    create: {
      userId: founder.id,
      title: "45 Min Paid Consultation",
      slug: "architecture-review",
      duration: 45,
      videoCallProvider: "CALMEET",
      description: "Deep-dive architecture & growth review. Verified upfront payment via Razorpay.",
      requiresPayment: true,
      price: 1999,
      currency: "INR",
      isActive: true,
      views: 19,
    },
  });

  await prisma.eventType.upsert({
    where: { userId_slug: { userId: founder.id, slug: "team-sales-rr" } },
    update: { teamId: team.id, schedulingType: "ROUND_ROBIN", isActive: true },
    create: {
      userId: founder.id,
      teamId: team.id,
      schedulingType: "ROUND_ROBIN",
      title: "30 Min Team Round-Robin Call",
      slug: "team-sales-rr",
      duration: 30,
      videoCallProvider: "CALMEET",
      description: "Automatically load-balanced across available GTM team members.",
      isActive: true,
      views: 15,
    },
  });

  // 5. Populate upcoming Booking with AI Pre-Meeting Brief
  const existingBooking = await prisma.booking.findFirst({
    where: { eventTypeId: demoEvent.id, guestEmail: "partner@ycombinator.com" },
  });

  if (!existingBooking) {
    const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 15 * 60 * 1000);
    await prisma.booking.create({
      data: {
        eventTypeId: demoEvent.id,
        userId: founder.id,
        guestName: "Garry Partner",
        guestEmail: "partner@ycombinator.com",
        guestTimezone: "America/Los_Angeles",
        startTime: start,
        endTime: end,
        status: "CONFIRMED",
        paymentStatus: "PAID",
        notes: "Interested in seeing your paid consultation flow, AI briefs, and team round-robin latency.",
        aiBrief: JSON.stringify({
          summary:
            'Garry Partner (from ycombinator.com) booked 15 Min Product Demo (15m) categorized as Partnership. Stated goal: "Interested in seeing your paid consultation flow, AI briefs, and team round-robin latency."',
          intentTag: "Partnership",
          leadScore: 95,
          urgency: "High",
          companyDomain: "ycombinator.com",
          suggestedAgenda: [
            "Walk through live Razorpay checkout & HMAC verification",
            "Demonstrate real-time Round-Robin host selection & AI brief scoring",
            "Discuss weekly booking volume & revenue retention metrics",
          ],
          generatedBy: "heuristic",
        }),
      },
    });
  }

  // 6. Real Subscription Payment Ledger Record
  const orderId = "order_seed_pro_demo_001";
  await prisma.subscriptionPayment.upsert({
    where: { orderId },
    update: {},
    create: {
      userId: founder.id,
      plan: "PRO",
      billingCycle: "MONTHLY",
      amount: 999,
      currency: "INR",
      orderId,
      paymentId: "pay_seed_pro_demo_001",
      signature: crypto.randomBytes(16).toString("hex"),
      invoiceNumber: "INV-202612-SEED01",
      status: "PAID",
      periodStart: new Date(),
      periodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  });

  console.log("Seed completed successfully! Demo login: founder@calmeet.app / CalMeetDemo!2026");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
