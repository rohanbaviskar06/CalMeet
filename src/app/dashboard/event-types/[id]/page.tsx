import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { EventTypeForm } from "@/components/dashboard/event-type-form";

export default async function EditEventTypePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    redirect("/login");
  }

  const userId = (session.user as any).id;
  const { id } = await params;

  const [eventType, user, memberships] = await Promise.all([
    prisma.eventType.findUnique({
      where: {
        id,
        userId,
      },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { plan: true },
    }),
    prisma.teamMember.findMany({
      where: { userId },
      include: { team: { select: { id: true, name: true } } },
    }),
  ]);

  if (!eventType) {
    notFound();
  }

  const teams = memberships.map((m) => m.team);

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Edit Event Type</h1>
        <p className="text-muted-foreground">
          Update your meeting settings, paid checkout, and team routing.
        </p>
      </div>

      <EventTypeForm initialData={eventType} userPlan={user?.plan || "FREE"} teams={teams} />
    </div>
  );
}
