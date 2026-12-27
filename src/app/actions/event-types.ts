"use server";

import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { sanitizeHtml } from "@/lib/sanitize";
import { getPlanLimits } from "@/lib/plans";

export async function toggleEventTypeStatus(id: string, currentStatus: boolean) {
  const session = await getServerSession(authOptions);
  if (!session?.user) throw new Error("Unauthorized");

  const userId = (session.user as any).id;
  await prisma.eventType.update({
    where: {
      id,
      userId: userId,
    },
    data: { isActive: !currentStatus },
  });

  revalidatePath("/dashboard/event-types");
}

export async function deleteEventType(id: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user) throw new Error("Unauthorized");

  const userId = (session.user as any).id;
  await prisma.eventType.delete({
    where: {
      id,
      userId: userId,
    },
  });

  revalidatePath("/dashboard/event-types");
}

export async function createEventType(data: {
  title: string;
  description: string;
  duration: number;
  videoCallProvider?: string;
  slug?: string;
  requiresPayment?: boolean;
  price?: number | null;
  currency?: string;
  schedulingType?: "PERSONAL" | "ROUND_ROBIN" | "COLLECTIVE";
  teamId?: string | null;
}) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    throw new Error("Unauthorized");
  }
  const userId = (session.user as any).id;

  // Enforce plan limits
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { plan: true },
  });

  const limits = getPlanLimits(user?.plan);

  if (data.requiresPayment && !limits.allowPaidBookings) {
    throw new Error(
      "Accepting payments for bookings requires a Teams (Pro), Organization, or Enterprise plan."
    );
  }

  const schedulingType = data.schedulingType || "PERSONAL";
  let validTeamId: string | null = null;
  if (schedulingType !== "PERSONAL") {
    if (!limits.allowRoundRobin) {
      throw new Error(
        "Team Round-Robin and Collective scheduling requires a Teams (Pro), Organization, or Enterprise plan."
      );
    }
    if (!data.teamId) {
      throw new Error("Please select a team for Round-Robin or Collective scheduling.");
    }
    const membership = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId: data.teamId, userId } },
    });
    if (!membership) {
      throw new Error("You do not belong to the selected team.");
    }
    validTeamId = data.teamId;
  }

  const activeEventTypesCount = await prisma.eventType.count({
    where: { userId, isActive: true },
  });

  if (activeEventTypesCount >= limits.maxActiveEventTypes) {
    throw new Error(
      `Your current plan allows up to ${limits.maxActiveEventTypes} active event type. Please upgrade your plan for unlimited scheduling links.`
    );
  }

  let finalSlug = "";
  if (data.slug) {
    finalSlug = data.slug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
  } else {
    const baseSlug = data.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
    finalSlug = `${baseSlug}-${Math.floor(Math.random() * 1000)}`;
  }

  const existing = await prisma.eventType.findFirst({
    where: { userId, slug: finalSlug },
  });

  if (existing) {
    finalSlug = `${finalSlug}-${Math.floor(Math.random() * 1000)}`;
  }

  const cleanDescription = data.description ? sanitizeHtml(data.description) : "";

  await prisma.eventType.create({
    data: {
      title: data.title,
      description: cleanDescription,
      duration: data.duration,
      videoCallProvider: data.videoCallProvider || "GOOGLE_MEET",
      slug: finalSlug,
      userId,
      teamId: validTeamId,
      schedulingType,
      isActive: true,
      requiresPayment: Boolean(data.requiresPayment && (data.price || 0) > 0),
      price: data.requiresPayment ? data.price ?? null : null,
      currency: data.currency ?? "INR",
    },
  });

  revalidatePath("/dashboard/event-types");
  return { success: true };
}

export async function updateEventType(
  id: string,
  data: {
    title: string;
    description: string;
    duration: number;
    videoCallProvider?: string;
    slug?: string;
    requiresPayment?: boolean;
    price?: number | null;
    currency?: string;
    schedulingType?: "PERSONAL" | "ROUND_ROBIN" | "COLLECTIVE";
    teamId?: string | null;
  }
) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    throw new Error("Unauthorized");
  }
  const userId = (session.user as any).id;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { plan: true },
  });

  const limits = getPlanLimits(user?.plan);

  if (data.requiresPayment && !limits.allowPaidBookings) {
    throw new Error(
      "Accepting payments for bookings requires a Teams (Pro), Organization, or Enterprise plan."
    );
  }

  const schedulingType = data.schedulingType || "PERSONAL";
  let validTeamId: string | null = null;
  if (schedulingType !== "PERSONAL") {
    if (!limits.allowRoundRobin) {
      throw new Error(
        "Team Round-Robin and Collective scheduling requires a Teams (Pro), Organization, or Enterprise plan."
      );
    }
    if (!data.teamId) {
      throw new Error("Please select a team for Round-Robin or Collective scheduling.");
    }
    const membership = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId: data.teamId, userId } },
    });
    if (!membership) {
      throw new Error("You do not belong to the selected team.");
    }
    validTeamId = data.teamId;
  }

  const cleanDescription =
    data.description !== undefined ? sanitizeHtml(data.description) : undefined;

  let finalSlug: string | undefined;
  if (data.slug) {
    finalSlug = data.slug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");

    const existing = await prisma.eventType.findFirst({
      where: { userId, slug: finalSlug, NOT: { id } },
    });

    if (existing) {
      finalSlug = `${finalSlug}-${Math.floor(Math.random() * 1000)}`;
    }
  }

  await prisma.eventType.update({
    where: { id, userId },
    data: {
      title: data.title,
      ...(cleanDescription !== undefined ? { description: cleanDescription } : {}),
      duration: data.duration,
      videoCallProvider: data.videoCallProvider,
      ...(finalSlug ? { slug: finalSlug } : {}),
      schedulingType,
      teamId: validTeamId,
      requiresPayment: Boolean(data.requiresPayment && (data.price || 0) > 0),
      price: data.requiresPayment ? data.price ?? null : null,
      currency: data.currency ?? "INR",
    },
  });

  revalidatePath("/dashboard/event-types");
  return { success: true };
}
