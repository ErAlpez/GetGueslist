import "server-only";

import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { createTicketToken, hashTicketToken } from "@/lib/tickets";

const sampleGuests = [
  ["Alex", "Morgan"],
  ["Jordan", "Lee"],
  ["Taylor", "Reed"],
  ["Casey", "Nguyen"],
  ["Riley", "Patel"],
  ["Avery", "Brooks"],
  ["Quinn", "Rivera"],
  ["Jamie", "Kim"],
  ["Skyler", "Bennett"],
  ["Parker", "Diaz"],
  ["Drew", "Campbell"],
  ["Rowan", "Cruz"],
  ["Emerson", "Wong"],
  ["Finley", "Turner"],
  ["Reese", "Shah"],
  ["Cameron", "Foster"],
  ["Dakota", "Price"],
  ["Sage", "Baker"],
  ["Elliot", "Ward"],
  ["Robin", "Bell"],
  ["Morgan", "Ellis"],
  ["Kendall", "Ross"],
  ["Noah", "Chen"],
  ["Maya", "Singh"],
  ["Sam", "Parker"],
] as const;

export async function createWelcomeSampleEvent(
  transaction: Prisma.TransactionClient,
  workspaceId: string,
  actorId: string,
) {
  const startsAt = new Date();
  startsAt.setUTCDate(startsAt.getUTCDate() + 7);
  startsAt.setUTCHours(10, 0, 0, 0);
  const endsAt = new Date(startsAt.getTime() + 3 * 60 * 60 * 1000);
  const event = await transaction.event.create({
    data: {
      workspaceId,
      name: "Sample Tech Meetup — 25 Guests",
      slug: "sample-tech-meetup",
      description: "Explore your new workspace and try checking in a sample guest.",
      category: "Networking",
      type: "Meetup",
      format: "PHYSICAL",
      visibility: "PRIVATE",
      status: "DRAFT",
      startsAt,
      endsAt,
      timezone: "Asia/Manila",
      venue: "The Greenhouse",
      capacity: 50,
      organizerName: "VenuGuestPass Sample Team",
      settings: { create: { allowRegistration: false } },
      modules: {
        create: [
          { key: "guest_registration", enabled: true },
          { key: "qr_ticketing", enabled: true },
          { key: "attendance", enabled: true },
          { key: "invitations", enabled: false },
          { key: "rsvp", enabled: false },
          { key: "nfc_check_in", enabled: false },
          { key: "sessions", enabled: false },
          { key: "meals", enabled: false },
        ],
      },
      registrationForm: { create: { published: false } },
    },
    select: { id: true },
  });
  const ticketType = await transaction.ticketType.create({
    data: { eventId: event.id, name: "General admission", capacity: 50 },
    select: { id: true },
  });

  const attendees: Array<Prisma.AttendeeCreateManyInput & { id: string }> = sampleGuests.map(([firstName, lastName], index) => {
    const emailName = `${firstName}.${lastName}`.toLowerCase();
    return {
      id: randomUUID(),
      workspaceId,
      firstName,
      lastName,
      email: `${emailName}${index + 1}@example.test`,
    };
  });
  await transaction.attendee.createMany({ data: attendees });

  const registrations: Array<Prisma.EventRegistrationCreateManyInput & { id: string }> = attendees.map((attendee, index) => ({
    id: randomUUID(),
    eventId: event.id,
    attendeeId: attendee.id,
    ticketTypeId: ticketType.id,
    category: "GENERAL",
    rsvpStatus: "ACCEPTED",
    registrationSource: "sample",
    registeredAt: new Date(Date.now() - (sampleGuests.length - index) * 5 * 60_000),
  }));
  await transaction.eventRegistration.createMany({ data: registrations });

  const tickets: Prisma.TicketCreateManyInput[] = registrations.map((registration) => {
    const id = randomUUID();
    return {
      id,
      registrationId: registration.id,
      tokenHash: hashTicketToken(createTicketToken(id)),
      status: "ACTIVE",
    };
  });
  await transaction.ticket.createMany({ data: tickets });
  await transaction.activityLog.create({
    data: {
      workspaceId,
      actorId,
      action: "event.created",
      entityType: "event",
      entityId: event.id,
      metadata: { sampleEvent: true },
    },
  });

  return event;
}
