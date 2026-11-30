"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getWorkspaceContext } from "@/lib/workspace";
import { workspaceRoleHasPermission } from "@/lib/workspace-roles";

export async function retryAutomatedDeliveryAction(formData: FormData) {
  const context = await getWorkspaceContext();
  if (!context) return { success: false, error: "Sign in to retry this delivery." };
  if (!workspaceRoleHasPermission(context.membership.role, "events.manage")) {
    return { success: false, error: "You don’t have permission to retry event deliveries." };
  }

  const eventId = String(formData.get("eventId") ?? "");
  const deliveryId = String(formData.get("deliveryId") ?? "");
  if (!eventId || !deliveryId) return { success: false, error: "Choose a valid delivery to retry." };

  const prisma = getPrisma();
  const event = await prisma.event.findFirst({
    where: {
      workspaceId: context.workspace.id,
      archivedAt: null,
      OR: [{ id: eventId }, { slug: eventId }],
    },
    select: { id: true, slug: true },
  });
  if (!event) return { success: false, error: "This event is unavailable." };

  const delivery = await prisma.automatedEmailDelivery.findFirst({
    where: { id: deliveryId, registration: { eventId: event.id } },
    select: { id: true, status: true },
  });
  if (!delivery || delivery.status !== "FAILED") {
    return { success: false, error: "Only failed deliveries can be retried." };
  }

  const updated = await prisma.automatedEmailDelivery.updateMany({
    where: { id: delivery.id, status: "FAILED" },
    data: {
      status: "PENDING",
      attempts: 0,
      nextAttemptAt: new Date(),
      lockedAt: null,
      lastError: null,
    },
  });
  if (updated.count !== 1) return { success: false, error: "This delivery changed. Refresh and try again." };

  revalidatePath(`/dashboard/events/${event.id}/communications`);
  return { success: true, message: "Delivery queued for retry." };
}
