"use client";

import { useEffect } from "react";
import { clearOfflineVenuGuestPassData, offlineVenuGuestPassIdentityKey } from "@/lib/offline-venuguestpass";
import { clearOfflineCheckInQueue } from "@/lib/offline-checkin";

export function OfflineWorkspaceContext({ userId, workspaceId }: { userId: string; workspaceId: string }) {
  useEffect(() => {
    try {
      const rawIdentity = window.localStorage.getItem(offlineVenuGuestPassIdentityKey);
      const previousIdentity = rawIdentity ? JSON.parse(rawIdentity) as { userId?: string; workspaceId?: string } : null;
      if (
        previousIdentity
        && (previousIdentity.userId !== userId || previousIdentity.workspaceId !== workspaceId)
      ) {
        clearOfflineCheckInQueue();
        clearOfflineVenuGuestPassData();
      }
    } catch {
      clearOfflineCheckInQueue();
      clearOfflineVenuGuestPassData();
    }
    window.localStorage.setItem(offlineVenuGuestPassIdentityKey, JSON.stringify({ userId, workspaceId }));
  }, [userId, workspaceId]);

  return null;
}
