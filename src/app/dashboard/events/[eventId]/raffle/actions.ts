"use server";

import { createHash, randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getWorkspaceContext } from "@/lib/workspace";
import { workspaceRoleHasPermission } from "@/lib/workspace-roles";

type RaffleWinner = {
  id: string;
  name: string;
  drawnAt: string;
};

export type RaffleDrawResult =
  | { success: true; winner: RaffleWinner; remainingCount: number }
  | { success: false; error: string };

export async function drawRaffleWinnerAction(eventId: string, idempotencyKey: string): Promise<RaffleDrawResult> {
  const context = await getWorkspaceContext();
  if (!context) return { success: false, error: "Sign in to run this raffle." };
  if (!workspaceRoleHasPermission(context.membership.role, "events.manage")) {
    return { success: false, error: "You don’t have permission to run this raffle." };
  }
  if (!eventId || !z.string().uuid().safeParse(idempotencyKey).success) {
    return { success: false, error: "This draw request is invalid. Please try again." };
  }
  const requestHash = createHash("sha256").update(eventId).digest("hex");
  const prisma = getPrisma();

  try {
    let result: RaffleDrawResult | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        result = await prisma.$transaction(async (tx) => {
          const event = await tx.event.findFirst({
            where: { id: eventId, workspaceId: context.workspace.id, archivedAt: null },
            select: { id: true },
          });
          if (!event) return { success: false as const, error: "This event is unavailable." };

          const previousRequest = await tx.raffleDrawRequest.findUnique({
            where: { eventId_idempotencyKey: { eventId, idempotencyKey } },
          });
          if (previousRequest) {
            if (previousRequest.requestHash !== requestHash) {
              return { success: false as const, error: "This draw request key was already used." };
            }
            const previousWinner = await tx.eventRegistration.findUnique({
              where: { id: previousRequest.winnerRegistrationId },
              select: { attendee: { select: { firstName: true, lastName: true } } },
            });
            if (!previousWinner) {
              return { success: false as const, error: "The previous draw result is no longer available." };
            }
            return {
              success: true as const,
              winner: {
                id: previousRequest.winnerRegistrationId,
                name: `${previousWinner.attendee.firstName} ${previousWinner.attendee.lastName}`,
                drawnAt: previousRequest.drawnAt.toISOString(),
              },
              remainingCount: previousRequest.remainingCount,
            };
          }

          const eligible = await tx.eventRegistration.findMany({
            where: {
              eventId,
              attendanceLogs: {
                some: { eventId, workspaceId: context.workspace.id, action: "CHECK_IN" },
              },
              raffleDraws: { none: { eventId } },
            },
            select: {
              id: true,
              attendee: { select: { firstName: true, lastName: true } },
            },
          });
          if (eligible.length === 0) {
            return {
              success: false as const,
              error: "No checked-in guests remain. Reset the raffle to include previous winners again.",
            };
          }

          const selected = eligible[randomInt(eligible.length)];
          const draw = await tx.raffleDraw.create({
            data: {
              eventId,
              registrationId: selected.id,
              operatorId: context.user.id,
            },
            select: { createdAt: true },
          });
          const remainingCount = eligible.length - 1;
          await tx.raffleDrawRequest.create({
            data: {
              eventId,
              idempotencyKey,
              requestHash,
              winnerRegistrationId: selected.id,
              remainingCount,
              drawnAt: draw.createdAt,
            },
          });

          return {
            success: true as const,
            winner: {
              id: selected.id,
              name: `${selected.attendee.firstName} ${selected.attendee.lastName}`,
              drawnAt: draw.createdAt.toISOString(),
            },
            remainingCount,
          };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        break;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034" && attempt < 2) {
          continue;
        }
        throw error;
      }
    }

    if (!result) return { success: false, error: "The draw could not be confirmed. Retry this same request." };

    if (result.success) revalidatePath(`/dashboard/events/${eventId}`);
    return result;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const previousRequest = await prisma.raffleDrawRequest.findUnique({
        where: { eventId_idempotencyKey: { eventId, idempotencyKey } },
      });
      if (previousRequest && previousRequest.requestHash === requestHash) {
        const winner = await prisma.eventRegistration.findUnique({
          where: { id: previousRequest.winnerRegistrationId },
          select: { attendee: { select: { firstName: true, lastName: true } } },
        });
        if (winner) {
          return {
            success: true,
            winner: {
              id: previousRequest.winnerRegistrationId,
              name: `${winner.attendee.firstName} ${winner.attendee.lastName}`,
              drawnAt: previousRequest.drawnAt.toISOString(),
            },
            remainingCount: previousRequest.remainingCount,
          };
        }
      }
      return { success: false, error: "Another draw just selected this guest. Spin again for a different winner." };
    }
    throw error;
  }
}

export async function resetRaffleAction(eventId: string): Promise<{ success: boolean; error?: string }> {
  const context = await getWorkspaceContext();
  if (!context) return { success: false, error: "Sign in to reset this raffle." };
  if (!workspaceRoleHasPermission(context.membership.role, "events.manage")) {
    return { success: false, error: "You don’t have permission to reset this raffle." };
  }

  const event = await getPrisma().event.findFirst({
    where: { id: eventId, workspaceId: context.workspace.id, archivedAt: null },
    select: { id: true },
  });
  if (!event) return { success: false, error: "This event is unavailable." };

  await getPrisma().raffleDraw.deleteMany({ where: { eventId } });
  revalidatePath(`/dashboard/events/${eventId}/raffle`);
  revalidatePath(`/dashboard/events/${eventId}`);
  return { success: true };
}
