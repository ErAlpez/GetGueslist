import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EventDeliveryList, type EventDeliveryRow } from "@/components/event-delivery-list";
import { getPreferences } from "@/lib/preferences";
import { getPrisma } from "@/lib/prisma";
import { requireWorkspacePermission } from "@/lib/workspace";

type EventCommunicationsPageProps = {
  params: Promise<{ eventId: string }>;
};

export default async function EventCommunicationsPage({ params }: EventCommunicationsPageProps) {
  const { eventId } = await params;
  const [{ locale }, context] = await Promise.all([
    getPreferences(),
    requireWorkspacePermission("events.manage", `/dashboard/events/${encodeURIComponent(eventId)}`),
  ]);
  const prisma = getPrisma();
  const event = await prisma.event.findFirst({
    where: {
      workspaceId: context.workspace.id,
      archivedAt: null,
      OR: [{ id: eventId }, { slug: eventId }],
    },
    select: { id: true, name: true, slug: true, timezone: true },
  });
  if (!event) notFound();

  return (
    <main className="event-communications-page">
      <Link className="event-communications-back" href={`/dashboard/events/${encodeURIComponent(event.slug)}`}>
        <ArrowLeft aria-hidden="true" size={15} /> Back to {event.name}
      </Link>
      <header className="page-heading-row">
        <div>
          <div className="page-kicker">EVENT OPERATIONS</div>
          <h1>Automated deliveries</h1>
          <p>Certificate, reminder, and follow-up status for {event.name}.</p>
        </div>
        <Mail aria-hidden="true" size={19} />
      </header>
      <section className="app-panel event-communications-panel">
        <div className="panel-heading-row">
          <div><h2>Delivery history</h2><p>Failed items can be retried. Sent means the email provider accepted the message.</p></div>
        </div>
        <Suspense fallback={<p role="status">Preparing delivery history</p>}>
          <DeliveryHistory eventId={event.id} locale={locale} timeZone={event.timezone} />
        </Suspense>
      </section>
    </main>
  );
}

async function DeliveryHistory({ eventId, locale, timeZone }: { eventId: string; locale: string; timeZone: string }) {
  const deliveries = await getPrisma().automatedEmailDelivery.findMany({
    where: { registration: { eventId } },
    include: {
      registration: {
        select: { attendee: { select: { firstName: true, lastName: true } } },
      },
    },
    orderBy: [{ scheduledAt: "desc" }, { createdAt: "desc" }],
    take: 200,
  });
  const rows: EventDeliveryRow[] = deliveries.map((delivery) => ({
    id: delivery.id,
    guestName: `${delivery.registration.attendee.firstName} ${delivery.registration.attendee.lastName}`,
    kind: delivery.kind,
    status: delivery.status,
    attempts: delivery.attempts,
    scheduledAt: delivery.scheduledAt.toISOString(),
    sentAt: delivery.sentAt?.toISOString() ?? null,
  }));

  return <EventDeliveryList eventId={eventId} locale={locale} rows={rows} timeZone={timeZone} />;
}
