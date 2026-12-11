import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarDays, Plus, Search } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { requireWorkspaceSection } from "@/lib/workspace";
import { workspaceRoleHasPermission } from "@/lib/workspace-roles";
import { getPreferences } from "@/lib/preferences";
import { localizeNode } from "@/lib/localization";
import { AnimatedMetric } from "@/components/animated-metric";
import EventNameLink from "@/components/event-name-link";
import EventOpenLink from "@/components/event-open-link";

type EventsPageProps = {
  searchParams: Promise<{ q?: string; page?: string }>;
};

const pageSize = 20;

export default async function EventsPage({ searchParams }: EventsPageProps) {
  const [{ locale }, context, params] = await Promise.all([
    getPreferences(),
    requireWorkspaceSection("events"),
    searchParams,
  ]);
  const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();
  const formatEventDateTime = (date: Date, timeZone: string) => {
    let formatter = dateTimeFormatters.get(timeZone);
    if (!formatter) {
      formatter = new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      });
      dateTimeFormatters.set(timeZone, formatter);
    }
    return formatter.format(date);
  };
  const canManageEvents = workspaceRoleHasPermission(context.membership.role, "events.manage");
  const query = params.q?.trim() ?? "";
  const requestedPage = Number(params.page ?? 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const where = {
    workspaceId: context.workspace.id,
    archivedAt: null,
    ...(query ? { name: { contains: query, mode: "insensitive" as const } } : {}),
  };
  const prisma = getPrisma();
  const findEvents = (pageNumber: number) => prisma.event.findMany({
    where,
    select: {
      id: true,
      slug: true,
      name: true,
      category: true,
      format: true,
      startsAt: true,
      endsAt: true,
      timezone: true,
      venue: true,
      capacity: true,
      status: true,
      _count: { select: { registrations: true } },
    },
    orderBy: [{ startsAt: "desc" }, { id: "desc" }],
    skip: (pageNumber - 1) * pageSize,
    take: pageSize,
  });
  const [totalCount, requestedEvents] = await Promise.all([
    prisma.event.count({ where }),
    findEvents(page),
  ]);
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(page, totalPages);
  const events = currentPage === page ? requestedEvents : await findEvents(currentPage);

  function pageHref(nextPage: number) {
    const search = new URLSearchParams();
    if (query) search.set("q", query);
    if (nextPage > 1) search.set("page", String(nextPage));
    const queryString = search.toString();
    return queryString ? `/dashboard/events?${queryString}` : "/dashboard/events";
  }

  return localizeNode((
    <div className="events-page">
      <div className="page-heading-row">
        <div><div className="page-kicker">EVENT MANAGEMENT</div><h1>My events</h1><p>Manage events and the details that bring them together.</p></div>
        {canManageEvents && <Link className="button button-dark app-primary-button" href="/dashboard/events/new"><Plus size={15} /> Create event</Link>}
      </div>
      <section className="app-panel events-table-panel">
        <div className="events-toolbar">
          <form action="/dashboard/events" className="dashboard-search-field event-search"><Search aria-hidden="true" size={14} /><input aria-label="Search events" defaultValue={query} name="q" placeholder="Search events" /><button aria-label="Search events" type="submit"><ArrowRight aria-hidden="true" size={13} /></button></form>
          <span className="event-count"><AnimatedMetric locale={locale} value={totalCount} /> {totalCount === 1 ? "event" : "events"}</span>
        </div>
        {events.length ? (
          <>
            <div className="events-table-scroll">
              <table className="events-table">
                <thead><tr><th>Event</th><th>Date & time</th><th>Venue</th><th>Guests</th><th>Status</th><th><span className="sr-only">Open event</span></th></tr></thead>
                <tbody>{events.map((event) => (
                  <tr key={event.id}>
                    <td><EventNameLink href={`/dashboard/events/${event.slug}`}>{event.name}</EventNameLink><span className="table-event-sub">{event.category} · {event.format.toLowerCase()}</span></td>
                    <td>
                      <div className="table-event-date-range">
                        <div><strong><span>Starts</span>:</strong><span>{formatEventDateTime(event.startsAt, event.timezone)}</span></div>
                        <div><strong><span>Ends</span>:</strong><span>{formatEventDateTime(event.endsAt, event.timezone)}</span></div>
                      </div>
                    </td>
                    <td>{event.venue || (event.format === "VIRTUAL" ? "Online" : "Not set")}</td>
                    <td><AnimatedMetric locale={locale} value={event._count.registrations} />{event.capacity ? <span className="table-capacity"> / {event.capacity}</span> : null}</td>
                    <td><span className={`status-pill status-${event.status.toLowerCase().replaceAll("_", "-")}`}>{event.status.toLowerCase().replaceAll("_", " ")}</span></td>
                    <td><EventOpenLink eventName={event.name} href={`/dashboard/events/${event.slug}`} /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="table-pagination">
                <span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, totalCount)} of {totalCount} events</span>
                <div>
                  <Link aria-disabled={currentPage <= 1} className={currentPage <= 1 ? "disabled" : ""} href={pageHref(Math.max(1, currentPage - 1))} prefetch={false}><ArrowLeft size={13} /> Previous</Link>
                  <span>Page {currentPage} of {totalPages}</span>
                  <Link aria-disabled={currentPage >= totalPages} className={currentPage >= totalPages ? "disabled" : ""} href={pageHref(Math.min(totalPages, currentPage + 1))} prefetch={false}>Next <ArrowRight size={13} /></Link>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="empty-state events-empty">
            <span className="empty-state-icon"><CalendarDays size={20} /></span>
            <strong>{query ? "No events match that search" : "Your next event starts here"}</strong>
            <p>{query ? "Try a different event name." : "Create a draft, add your event details, and invite your first guests."}</p>
            {!query && canManageEvents && <Link className="button button-dark app-primary-button" href="/dashboard/events/new"><Plus size={14} /> Create event</Link>}
          </div>
        )}
      </section>
    </div>
  ), locale);
}
