import { NextRequest, NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { getPlanLimits } from "@/lib/plans";
import { getAppUrl } from "@/lib/url";
import { sanitizeHtml } from "@/lib/sanitize";

export async function GET(req: NextRequest) {
  const authResult = await authenticateApiKey(req);
  if ("errorResponse" in authResult) {
    return authResult.errorResponse;
  }
  const { user } = authResult;

  try {
    const eventTypes = await prisma.eventType.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        slug: true,
        description: true,
        duration: true,
        isActive: true,
        videoCallProvider: true,
        schedulingType: true,
        requiresPayment: true,
        price: true,
        currency: true,
        views: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { bookings: true },
        },
      },
    });

    const baseUrl = getAppUrl();

    return NextResponse.json({
      success: true,
      data: eventTypes.map((et) => ({
        id: et.id,
        title: et.title,
        slug: et.slug,
        description: et.description,
        duration: et.duration,
        isActive: et.isActive,
        videoCallProvider: et.videoCallProvider,
        schedulingType: et.schedulingType,
        requiresPayment: et.requiresPayment,
        price: et.price,
        currency: et.currency,
        views: et.views,
        totalBookings: et._count.bookings,
        bookingUrl: `${baseUrl}/${user.username || "user"}/${et.slug}`,
        createdAt: et.createdAt.toISOString(),
      })),
    });
  } catch (err: any) {
    console.error("API GET /v1/event-types error:", err);
    return NextResponse.json(
      { error: "Internal Server Error", message: err.message },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const authResult = await authenticateApiKey(req);
  if ("errorResponse" in authResult) {
    return authResult.errorResponse;
  }
  const { user } = authResult;

  try {
    const body = await req.json();
    const {
      title,
      description,
      duration = 30,
      slug,
      videoCallProvider = "CALMEET",
      requiresPayment = false,
      price = null,
      currency = "INR",
    } = body;

    if (!title || typeof title !== "string") {
      return NextResponse.json(
        { error: "Bad Request", message: "title is required" },
        { status: 400 }
      );
    }

    const limits = getPlanLimits(user.plan);
    const activeCount = await prisma.eventType.count({
      where: { userId: user.id, isActive: true },
    });

    if (activeCount >= limits.maxActiveEventTypes) {
      return NextResponse.json(
        {
          error: "Plan Limit Reached",
          message: `Current plan allows ${limits.maxActiveEventTypes} active event type(s).`,
        },
        { status: 403 }
      );
    }

    if (requiresPayment && !limits.allowPaidBookings) {
      return NextResponse.json(
        { error: "Plan Upgrade Required", message: "Paid event types require a Teams (Pro) plan or higher." },
        { status: 403 }
      );
    }

    let finalSlug = (slug || title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");

    const existing = await prisma.eventType.findFirst({
      where: { userId: user.id, slug: finalSlug },
    });
    if (existing) {
      finalSlug = `${finalSlug}-${Math.floor(Math.random() * 1000)}`;
    }

    const created = await prisma.eventType.create({
      data: {
        userId: user.id,
        title: title.trim(),
        slug: finalSlug,
        description: description ? sanitizeHtml(description) : "",
        duration: Number(duration) || 30,
        videoCallProvider,
        requiresPayment: Boolean(requiresPayment && Number(price) > 0),
        price: requiresPayment ? Number(price) : null,
        currency,
        isActive: true,
      },
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          ...created,
          bookingUrl: `${getAppUrl()}/${user.username || "user"}/${created.slug}`,
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "Bad Request", message: err?.message || "Failed to create event type" },
      { status: 400 }
    );
  }
}
