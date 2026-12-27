import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { EventTypeForm } from "@/components/dashboard/event-type-form";

export default async function NewEventTypePage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect("/login");
  }

  const userId = (session.user as any).id;
  const [user, memberships] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { plan: true },
    }),
    prisma.teamMember.findMany({
      where: { userId },
      include: { team: { select: { id: true, name: true } } },
    }),
  ]);

  const teams = memberships.map((m) => m.team);

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Create Event Type</h1>
        <p className="text-muted-foreground">
          Add a new personal, team round-robin, or paid consultation link.
        </p>
      </div>

      <EventTypeForm userPlan={user?.plan || "FREE"} teams={teams} />
    </div>
  );
}
