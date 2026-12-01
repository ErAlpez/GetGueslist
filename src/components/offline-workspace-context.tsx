"use client";

import { useEffect } from "react";
import { clearOfflineVenuGuestPassData, offlineVenuGuestPassIdentityKey } from "@/lib/offline-venuguestpass";
import { clearOfflineCheckInQueue } from "@/lib/offline-checkin";

type OfflineIdentity = { userId: string; workspaceId: string } | { invalid: true };

function readOfflineIdentity(): OfflineIdentity | null {
  let rawIdentity: string | null;
  try {
    rawIdentity = window.localStorage.getItem(offlineVenuGuestPassIdentityKey);
  } catch {
    return { invalid: true };
  }
  if (!rawIdentity) return null;

  try {
    const identity: unknown = JSON.parse(rawIdentity);
    if (
      typeof identity === "object"
      && identity !== null
      && "userId" in identity
      && typeof identity.userId === "string"
      && "workspaceId" in identity
      && typeof identity.workspaceId === "string"
    ) {
      return { userId: identity.userId, workspaceId: identity.workspaceId };
    }
  } catch {
    return { invalid: true };
  }
  return { invalid: true };
}

function clearOfflineData() {
  try {
    clearOfflineCheckInQueue();
  } catch (error) {
    console.error("Offline check-in data could not be cleared.", error);
  }
  try {
    clearOfflineVenuGuestPassData();
  } catch (error) {
    console.error("Offline guest data could not be cleared.", error);
  }
}

export function OfflineWorkspaceContext({ userId, workspaceId }: { userId: string; workspaceId: string }) {
  useEffect(() => {
    const previousIdentity = readOfflineIdentity();
    if (
      previousIdentity
      && ("invalid" in previousIdentity
        || previousIdentity.userId !== userId
        || previousIdentity.workspaceId !== workspaceId)
    ) {
      clearOfflineData();
    }
    try {
      window.localStorage.setItem(offlineVenuGuestPassIdentityKey, JSON.stringify({ userId, workspaceId }));
    } catch (error) {
      console.error("The offline workspace identity could not be stored.", error);
    }

    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      const currentIdentity = readOfflineIdentity();
      if (
        !currentIdentity
        || "invalid" in currentIdentity
        || currentIdentity.userId !== userId
        || currentIdentity.workspaceId !== workspaceId
      ) {
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, [userId, workspaceId]);

  return null;
}
