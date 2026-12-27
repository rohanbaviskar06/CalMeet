import { NextRequest, NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { generateZonedSlotsForDate } from "@/lib/timezone";
import { getGoogleCalendarBusyTimes } from "@/lib/google-calendar";
import { decryptCredentials } from "@/lib/crypto";

export async function GET(req: NextRequest) {
  const authResult = await authenticateApiKey(req);
  if ("errorResponse" in authResult) {
    return authResult.errorResponse;
  }
  const { user } = authResult;

  const { searchParams } = new URL(req.url);
  const eventTypeId = searchParams.get("eventTypeId");
  const dateStr = searchParams.get("date") || new Date().toISOString().slice(0, 10);
  const guestTimezone = searchParams.get("timezone") || user.timezone || "UTC";
  const timeFormat = (searchParams.get("timeFormat") === "24h" ? "24h" : "12h") as "12h" | "24h";

  if (!eventTypeId) {
    return NextResponse.json(
      { error: "Bad Request", message: "eventTypeId query parameter is required" },
      { status: 400 }
    );
  }

  const eventType = await prisma.eventType.findFirst({
    where: { id: eventTypeId, userId: user.id, isActive: true },
  });

  if (!eventType) {
    return NextResponse.json(
      { error: "Not Found", message: "Active event type not found" },
      { status: 404 }
    );
  }

  const targetDate = new Date(`${dateStr}T12:00:00Z`);
  if (isNaN(targetDate.getTime())) {
    return NextResponse.json(
      { error: "Bad Request", message: "Invalid date format. Use YYYY-MM-DD" },
      { status: 400 }
    );
  }

  const dayStart = new Date(targetDate.getTime() - 24 * 60 * 60 * 1000);
  const dayEnd = new Date(targetDate.getTime() + 48 * 60 * 60 * 1000);

  const [availabilities, activeBookings, gcalBusy, prefRec, availConfigRec] =
    await Promise.all([
      prisma.availability.findMany({ where: { userId: user.id } }),
      prisma.booking.findMany({
        where: {
          userId: user.id,
          status: { in: ["CONFIRMED", "PENDING"] },
          startTime: { gte: dayStart, lte: dayEnd },
        },
        select: { startTime: true, endTime: true },
      }),
      getGoogleCalendarBusyTimes(user.id, dayStart, dayEnd).catch(() => []),
      prisma.integration.findFirst({ where: { userId: user.id, type: "user_preferences" } }),
      prisma.integration.findFirst({ where: { userId: user.id, type: "availability_config" } }),
    ]);

  let outOfOffice: { enabled?: boolean; start?: string; end?: string } | undefined;
  if (prefRec?.credentials) {
    const prefs = decryptCredentials<any>(prefRec.credentials);
    if (prefs?.outOfOfficeEnabled) {
      outOfOffice = {
        enabled: true,
        start: prefs.outOfOfficeStart,
        end: prefs.outOfOfficeEnd,
      };
    }
  }

  let overrides: any[] = [];
  if (availConfigRec?.credentials) {
    const cfg = decryptCredentials<any>(availConfigRec.credentials);
    if (Array.isArray(cfg?.overrides)) overrides = cfg.overrides;
  }

  const slots = generateZonedSlotsForDate({
    targetDate,
    hostTimezone: user.timezone || "UTC",
    guestTimezone,
    availabilities,
    duration: eventType.duration,
    bookings: [
      ...activeBookings,
      ...gcalBusy.map((b) => ({ startTime: b.start, endTime: b.end })),
    ],
    overrides,
    outOfOffice,
    timeFormat,
  });

  return NextResponse.json({
    success: true,
    date: dateStr,
    hostTimezone: user.timezone || "UTC",
    guestTimezone,
    count: slots.length,
    slots,
  });
}
