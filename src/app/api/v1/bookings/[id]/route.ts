import { NextRequest, NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { generateBookingGuestToken } from "@/lib/booking-auth";
import { cancelBookingWithReason, rescheduleBooking } from "@/app/actions/bookings";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await authenticateApiKey(req);
  if ("errorResponse" in authResult) {
    return authResult.errorResponse;
  }
  const { user } = authResult;
  const { id } = await params;

  const booking = await prisma.booking.findFirst({
    where: {
      id,
      OR: [{ userId: user.id }, { eventType: { userId: user.id } }],
    },
    include: {
      eventType: {
        select: {
          id: true,
          title: true,
          slug: true,
          duration: true,
          videoCallProvider: true,
        },
      },
    },
  });

  if (!booking) {
    return NextResponse.json({ error: "Not Found", message: "Booking not found" }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    data: {
      ...booking,
      startTime: booking.startTime.toISOString(),
      endTime: booking.endTime.toISOString(),
      createdAt: booking.createdAt.toISOString(),
      updatedAt: booking.updatedAt.toISOString(),
    },
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await authenticateApiKey(req);
  if ("errorResponse" in authResult) {
    return authResult.errorResponse;
  }
  const { user } = authResult;
  const { id } = await params;

  const booking = await prisma.booking.findFirst({
    where: {
      id,
      OR: [{ userId: user.id }, { eventType: { userId: user.id } }],
    },
  });

  if (!booking) {
    return NextResponse.json({ error: "Not Found", message: "Booking not found" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const { startTime, endTime, reason } = body;
    if (!startTime || !endTime) {
      return NextResponse.json(
        { error: "Bad Request", message: "startTime and endTime ISO strings are required" },
        { status: 400 }
      );
    }

    const token = generateBookingGuestToken(booking);
    const result = await rescheduleBooking({
      bookingId: booking.id,
      newStartTime: startTime,
      newEndTime: endTime,
      reason: reason || "Rescheduled via REST API",
      rescheduledBy: "HOST",
      token,
    });

    if (!result.success) {
      return NextResponse.json({ error: "Reschedule Failed", message: result.error }, { status: 400 });
    }

    return NextResponse.json({ success: true, data: result.booking });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Bad Request", message: err?.message || "Invalid JSON payload" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await authenticateApiKey(req);
  if ("errorResponse" in authResult) {
    return authResult.errorResponse;
  }
  const { user } = authResult;
  const { id } = await params;

  const booking = await prisma.booking.findFirst({
    where: {
      id,
      OR: [{ userId: user.id }, { eventType: { userId: user.id } }],
    },
  });

  if (!booking) {
    return NextResponse.json({ error: "Not Found", message: "Booking not found" }, { status: 404 });
  }

  const { searchParams } = new URL(req.url);
  const reason = searchParams.get("reason") || "Cancelled via REST API";

  try {
    const token = generateBookingGuestToken(booking);
    await cancelBookingWithReason({
      bookingId: booking.id,
      reason,
      cancelledBy: "HOST",
      token,
    });
    return NextResponse.json({ success: true, message: "Booking cancelled successfully" });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Cancellation Failed", message: err?.message || "Could not cancel booking" },
      { status: 400 }
    );
  }
}
