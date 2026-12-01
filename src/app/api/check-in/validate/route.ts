import { z } from "zod";
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { getPrisma } from "@/lib/prisma";
import { getWorkspaceContext } from "@/lib/workspace";
import { workspaceRoleHasPermission } from "@/lib/workspace-roles";
import { getTicketIdFromToken, hashTicketToken, verifyTicketToken } from "@/lib/tickets";
import { getMobileCheckinAccess, hasMobileCheckinCookie } from "@/lib/mobile-checkin";

export const maxDuration = 30;

const requestSchema = z.object({
  eventId: z.string().min(1),
  token: z.string().min(1).max(500),
  idempotencyKey: z.string().uuid(),
  deviceId: z.string().max(120).optional(),
  checkpointId: z.string().min(1).max(100).optional(),
});

class CheckpointCapacityReached extends Error {}

const checkinRequestRetentionMs = 90 * 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
  const hasMobileCookie = await hasMobileCheckinCookie();
  const mobileAccess = hasMobileCookie ? await getMobileCheckinAccess() : null;
  const context = hasMobileCookie ? null : await getWorkspaceContext();
  if (hasMobileCookie && !mobileAccess) {
    return Response.json({ result: "unauthorized", message: "This phone scanner session has expired or been revoked." }, { status: 401 });
  }
  if (!mobileAccess && !context) return Response.json({ result: "unauthorized" }, { status: 401 });
  if (context && !workspaceRoleHasPermission(context.membership.role, "checkin.perform")) {
    return Response.json({ result: "forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ result: "invalid_request", message: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ result: "invalid_request", message: "Provide an event and ticket token." }, { status: 400 });
  }

  const { eventId, token, idempotencyKey, deviceId, checkpointId } = parsed.data;
  if (mobileAccess && eventId !== mobileAccess.eventId) {
    return Response.json({ result: "forbidden", message: "This scanner is not paired with that event." }, { status: 403 });
  }

  const prisma = getPrisma();
  const now = new Date();
  const workspaceId = mobileAccess?.workspaceId ?? context?.workspace.id;
  if (!workspaceId) return Response.json({ result: "unauthorized" }, { status: 401 });
  const requestHash = createHash("sha256")
    .update(`${eventId}\0${hashTicketToken(token)}\0${checkpointId ?? ""}`)
    .digest("hex");

  if (mobileAccess) {
    const activeSession = await prisma.mobileCheckinAccess.updateMany({
      where: {
        id: mobileAccess.id,
        revokedAt: null,
        sessionExpiresAt: { gt: now },
      },
      data: { lastSeenAt: now },
    });
    if (activeSession.count !== 1) {
      return Response.json({ result: "unauthorized", message: "This phone scanner session has expired or been revoked." }, { status: 401 });
    }
  }

  if (!verifyTicketToken(token)) {
    return Response.json({ result: "invalid_ticket", message: "This ticket isn’t valid." }, { status: 404 });
  }

  const ticketId = getTicketIdFromToken(token);
  if (!ticketId) {
    return Response.json({ result: "invalid_ticket", message: "This ticket isn’t valid." }, { status: 404 });
  }

  let result: Awaited<ReturnType<typeof validateTicket>>;
  try {
    result = await validateTicket(ticketId, workspaceId, requestHash);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const previousRequest = await prisma.checkinRequest.findUnique({
        where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey } },
      });
      if (previousRequest && previousRequest.expiresAt > now) {
        if (previousRequest.requestHash !== requestHash) {
          return Response.json({ result: "idempotency_conflict", message: "This scan request key was already used for a different ticket." }, { status: 409 });
        }
        result = await replayCheckinRequest(previousRequest);
      } else {
        const uniqueTarget = error.meta?.target;
        const duplicateCheckpointClaim =
          Array.isArray(uniqueTarget)
            ? uniqueTarget.includes("checkpointId") && uniqueTarget.includes("registrationId")
            : typeof uniqueTarget === "string" && uniqueTarget.includes("checkpointId_registrationId");
        if (checkpointId && duplicateCheckpointClaim) {
          return Response.json({ result: "already_claimed", message: "This guest has already claimed this checkpoint." }, { status: 409 });
        }
        throw error;
      }
    } else if (error instanceof CheckpointCapacityReached) {
      const checkpoint = checkpointId
        ? await prisma.eventCheckpoint.findFirst({
            where: { id: checkpointId, eventId },
            select: { id: true },
          })
        : null;
      return checkpoint
        ? Response.json({ result: "checkpoint_full", message: "This checkpoint has reached its capacity." }, { status: 409 })
        : Response.json({ result: "invalid_checkpoint", message: "This checkpoint is no longer available." }, { status: 404 });
    } else {
      throw error;
    }
  }

  async function replayCheckinRequest(previousRequest: {
    eventId: string;
    registrationId: string;
    checkpointId: string | null;
    result: string;
    occurredAt: Date;
  }) {
    const registration = await prisma.eventRegistration.findFirst({
      where: { id: previousRequest.registrationId, eventId: previousRequest.eventId },
      select: { attendee: { select: { firstName: true, lastName: true } } },
    });
    if (!registration) return { result: "invalid_ticket" as const };

    const attendeeName = `${registration.attendee.firstName} ${registration.attendee.lastName}`;
    if (previousRequest.result === "CLAIMED" && previousRequest.checkpointId) {
      const checkpoint = await prisma.eventCheckpoint.findFirst({
        where: { id: previousRequest.checkpointId, eventId: previousRequest.eventId },
        select: { name: true },
      });
      return {
        result: "claimed" as const,
        registrationId: previousRequest.registrationId,
        attendeeName,
        checkpointName: checkpoint?.name ?? "Checkpoint",
        replayed: true,
      };
    }
    return {
      result: "checked_in" as const,
      registrationId: previousRequest.registrationId,
      attendeeName,
      checkedInAt: previousRequest.occurredAt.toISOString(),
      replayed: true,
    };
  }

  async function validateTicket(ticketId: string, workspaceId: string, requestHash: string) {
    return prisma.$transaction(async (transaction) => {
    const previousRequest = await transaction.checkinRequest.findUnique({
      where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey } },
    });
    if (previousRequest && previousRequest.expiresAt > now) {
      if (previousRequest.requestHash !== requestHash) {
        return { result: "idempotency_conflict" as const };
      }
      const registration = await transaction.eventRegistration.findFirst({
        where: { id: previousRequest.registrationId, eventId: previousRequest.eventId },
        select: { attendee: { select: { firstName: true, lastName: true } } },
      });
      if (!registration) return { result: "invalid_ticket" as const };
      const attendeeName = `${registration.attendee.firstName} ${registration.attendee.lastName}`;
      if (previousRequest.result === "CLAIMED" && previousRequest.checkpointId) {
        const checkpoint = await transaction.eventCheckpoint.findFirst({
          where: { id: previousRequest.checkpointId, eventId: previousRequest.eventId },
          select: { name: true },
        });
        return {
          result: "claimed" as const,
          registrationId: previousRequest.registrationId,
          attendeeName,
          checkpointName: checkpoint?.name ?? "Checkpoint",
          replayed: true,
        };
      }
      return {
        result: "checked_in" as const,
        registrationId: previousRequest.registrationId,
        attendeeName,
        checkedInAt: previousRequest.occurredAt.toISOString(),
        replayed: true,
      };
    }
    if (previousRequest) {
      await transaction.checkinRequest.delete({ where: { id: previousRequest.id } });
    }
    const ticket = await transaction.ticket.findUnique({
      where: { id: ticketId },
      include: {
        registration: {
          include: {
            attendee: { select: { firstName: true, lastName: true, email: true } },
            event: {
              select: {
                id: true,
                workspaceId: true,
                name: true,
                startsAt: true,
                endsAt: true,
                timezone: true,
                status: true,
                archivedAt: true,
              },
            },
          },
        },
      },
    });

    if (
      !ticket ||
      ticket.tokenHash !== hashTicketToken(token) ||
      ticket.registration.event.id !== eventId ||
      ticket.registration.event.workspaceId !== workspaceId
    ) {
      return { result: "invalid_ticket" as const };
    }

    if (
      mobileAccess &&
      (ticket.registration.event.archivedAt ||
        ticket.registration.event.status === "COMPLETED" ||
        ticket.registration.event.status === "CANCELLED")
    ) {
      return { result: "event_unavailable" as const };
    }

    if (checkpointId) {
      if (ticket.status !== "USED") {
        return {
          result: "main_checkin_required" as const,
          attendeeName: `${ticket.registration.attendee.firstName} ${ticket.registration.attendee.lastName}`,
        };
      }

      const mainCheckin = await transaction.attendanceLog.findFirst({
        where: {
          eventId,
          registrationId: ticket.registrationId,
          action: "CHECK_IN",
        },
        select: { id: true },
      });
      if (!mainCheckin) {
        return {
          result: "main_checkin_required" as const,
          attendeeName: `${ticket.registration.attendee.firstName} ${ticket.registration.attendee.lastName}`,
        };
      }

      const checkpoint = await transaction.eventCheckpoint.findFirst({
        where: { id: checkpointId, eventId },
        select: { id: true, name: true, capacity: true },
      });
      if (!checkpoint) return { result: "invalid_checkpoint" as const };

      const scanDeviceId = mobileAccess?.id ?? deviceId;
      const claim = await transaction.checkpointClaim.create({
        data: {
          checkpointId: checkpoint.id,
          registrationId: ticket.registrationId,
          operatorId: mobileAccess ? null : context?.user.id ?? null,
          deviceId: scanDeviceId ?? null,
        },
        select: { createdAt: true },
      });

      const updated = await transaction.$executeRaw`
        UPDATE "EventCheckpoint"
        SET "claimedCount" = "claimedCount" + 1, "updatedAt" = CURRENT_TIMESTAMP
        WHERE "id" = ${checkpoint.id}
          AND "eventId" = ${eventId}
          AND ("capacity" IS NULL OR "claimedCount" < "capacity")
      `;
      if (updated !== 1) throw new CheckpointCapacityReached();

      await transaction.activityLog.create({
        data: {
          workspaceId,
          actorId: mobileAccess ? null : context?.user.id ?? null,
          action: "attendee.checkpoint_claimed",
          entityType: "checkpoint_claim",
          entityId: ticket.registrationId,
          metadata: {
            eventId,
            checkpointId: checkpoint.id,
            checkpointName: checkpoint.name,
            ...(mobileAccess ? { scanner: mobileAccess.deviceName } : {}),
          },
        },
      });

      await transaction.checkinRequest.create({
        data: {
          workspaceId,
          eventId,
          idempotencyKey,
          requestHash,
          result: "CLAIMED",
          registrationId: ticket.registrationId,
          checkpointId: checkpoint.id,
          occurredAt: claim.createdAt,
          expiresAt: new Date(now.getTime() + checkinRequestRetentionMs),
        },
      });

      return {
        result: "claimed" as const,
        registrationId: ticket.registrationId,
        attendeeName: `${ticket.registration.attendee.firstName} ${ticket.registration.attendee.lastName}`,
        checkpointName: checkpoint.name,
        replayed: false,
      };
    }

    if (ticket.status !== "ACTIVE") {
      const attendance = ticket.status === "USED"
        ? await transaction.attendanceLog.findFirst({
            where: { ticketId: ticket.id, action: "CHECK_IN" },
            select: { createdAt: true },
          })
        : null;
      return {
        result: ticket.status === "USED" ? "already_checked_in" as const : "ticket_unavailable" as const,
        attendeeName: `${ticket.registration.attendee.firstName} ${ticket.registration.attendee.lastName}`,
        eventName: ticket.registration.event.name,
        ...(attendance ? { checkedInAt: attendance.createdAt.toISOString() } : {}),
      };
    }

    const checkinNow = new Date();
    if (ticket.expiresAt && ticket.expiresAt <= checkinNow) {
      await transaction.ticket.update({
        where: { id: ticket.id },
        data: { status: "EXPIRED" },
      });
      return { result: "expired" as const };
    }

    const update = await transaction.ticket.updateMany({
      where: {
        id: ticket.id,
        status: "ACTIVE",
        OR: [{ expiresAt: null }, { expiresAt: { gt: checkinNow } }],
      },
      data: { status: "USED" },
    });

    if (update.count !== 1) {
      const attendance = await transaction.attendanceLog.findFirst({
        where: { ticketId: ticket.id, action: "CHECK_IN" },
        select: { createdAt: true },
      });
      return {
        result: "already_checked_in" as const,
        attendeeName: `${ticket.registration.attendee.firstName} ${ticket.registration.attendee.lastName}`,
        ...(attendance ? { checkedInAt: attendance.createdAt.toISOString() } : {}),
      };
    }

    const scanDeviceId = mobileAccess?.id ?? deviceId;
    if (scanDeviceId) {
      await transaction.checkinDevice.upsert({
        where: {
          workspaceId_deviceId: {
            workspaceId,
            deviceId: scanDeviceId,
          },
        },
        create: {
          workspaceId,
          eventId,
          deviceId: scanDeviceId,
          name: mobileAccess?.deviceName,
          lastSeenAt: checkinNow,
        },
        update: {
          eventId,
          lastSeenAt: checkinNow,
          ...(mobileAccess ? { name: mobileAccess.deviceName } : {}),
        },
      });
    }

    const attendance = await transaction.attendanceLog.create({
      data: {
        workspaceId,
        eventId,
        registrationId: ticket.registrationId,
        ticketId: ticket.id,
        action: "CHECK_IN",
        method: "qr",
        deviceId: scanDeviceId ?? null,
        operatorId: mobileAccess ? null : context?.user.id ?? null,
      },
      select: { createdAt: true },
    });

    await transaction.activityLog.create({
      data: {
        workspaceId,
        actorId: mobileAccess ? null : context?.user.id ?? null,
        action: "attendee.checked_in",
        entityType: "attendance",
        entityId: ticket.registrationId,
        metadata: {
          eventId,
          method: "qr",
          ...(mobileAccess ? { scanner: mobileAccess.deviceName } : {}),
        },
      },
    });

    if (ticket.registration.attendee.email) {
      await transaction.automatedEmailDelivery.create({
        data: {
          registrationId: ticket.registrationId,
          kind: "ATTENDANCE_CERTIFICATE",
          scheduledAt: attendance.createdAt,
        },
      });
    }

    await transaction.checkinRequest.create({
      data: {
        workspaceId,
        eventId,
        idempotencyKey,
        requestHash,
        result: "CHECKED_IN",
        registrationId: ticket.registrationId,
        occurredAt: attendance.createdAt,
        expiresAt: new Date(now.getTime() + checkinRequestRetentionMs),
      },
    });

    return {
      result: "checked_in" as const,
      registrationId: ticket.registrationId,
      attendeeName: `${ticket.registration.attendee.firstName} ${ticket.registration.attendee.lastName}`,
      eventName: ticket.registration.event.name,
      checkedInAt: attendance.createdAt.toISOString(),
      certificateEmailStatus: ticket.registration.attendee.email ? "queued" as const : "no_email" as const,
      replayed: false,
    };
    }, { maxWait: 10_000, timeout: 15_000 });
  }

  if (result.result === "invalid_ticket") {
    return Response.json({ result: "invalid_ticket", message: "This ticket isn’t valid for this event." }, { status: 404 });
  }
  if (result.result === "already_checked_in") {
    return Response.json({ ...result, message: "This ticket has already been used." }, { status: 409 });
  }
  if (result.result === "idempotency_conflict") {
    return Response.json({ result: "idempotency_conflict", message: "This scan request key was already used for a different ticket." }, { status: 409 });
  }
  if (result.result === "ticket_unavailable") {
    return Response.json({ ...result, message: "This ticket is cancelled or no longer active." }, { status: 409 });
  }
  if (result.result === "expired") {
    return Response.json({ ...result, message: "This ticket has expired." }, { status: 410 });
  }
  if (result.result === "event_unavailable") {
    return Response.json({ result: "forbidden", message: "This event is no longer available for check-in." }, { status: 403 });
  }
  if (result.result === "main_checkin_required") {
    return Response.json({ ...result, message: "Check in this guest at the main entrance before recording a checkpoint claim." }, { status: 409 });
  }
  if (result.result === "invalid_checkpoint") {
    return Response.json({ ...result, message: "This checkpoint is no longer available." }, { status: 404 });
  }
  if (result.result === "claimed") {
    return Response.json({ ...result }, { status: 200 });
  }
  if (result.result !== "checked_in") {
    console.error("Unexpected check-in validation result:", result.result);
    return Response.json({ result: "invalid_request", message: "This ticket could not be checked in." }, { status: 500 });
  }

  let certificateEmailStatus: "queued" | "no_email" | "sent" | "failed" | "generating" | undefined =
    result.certificateEmailStatus;
  if (!certificateEmailStatus) {
    const certificateDelivery = await prisma.automatedEmailDelivery.findUnique({
      where: {
        registrationId_kind: {
          registrationId: result.registrationId,
          kind: "ATTENDANCE_CERTIFICATE",
        },
      },
      select: { status: true },
    });
    certificateEmailStatus = certificateDelivery?.status === "SENT"
      ? "sent"
      : certificateDelivery?.status === "FAILED"
        ? "failed"
        : certificateDelivery?.status === "PROCESSING"
          ? "generating"
          : certificateDelivery
            ? "queued"
            : "no_email";
  }
  return Response.json({ ...result, certificateEmailStatus }, { status: 200 });
}
