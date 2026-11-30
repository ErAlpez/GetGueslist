import { syncOfflineCheckIn } from "@/lib/api";

export type QueuedCheckInStatus = "pending" | "needs_attention" | "confirmed";

export type QueuedCheckIn = {
  queueId: string;
  idempotencyKey: string;
  ownerKey: string;
  eventId: string;
  token: string;
  deviceId: string;
  queuedAt: string;
  status: QueuedCheckInStatus;
  attempts: number;
  message: string | null;
  resolvedAt: string | null;
};

export type OfflineCheckInSyncReport = {
  confirmed: number;
  needsAttention: number;
  pending: number;
};

const queueKey = "guestlist-offline-checkins";
export const offlineCheckInQueueEvent = "venuguestpass:offline-checkin-queue";

export function clearOfflineCheckInQueue() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(queueKey);
  if (typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent(offlineCheckInQueueEvent));
  }
}

export function countPendingOfflineCheckIns() {
  if (typeof window === "undefined") return 0;
  if (!window.localStorage || typeof window.localStorage.getItem !== "function") return 0;
  return readAllOfflineQueue().filter((item) => item.status === "pending").length;
}

function createId() {
  return window.crypto.randomUUID();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseQueueItem(value: unknown): QueuedCheckIn {
  if (!isRecord(value)
    || typeof value.eventId !== "string"
    || typeof value.token !== "string"
    || typeof value.deviceId !== "string"
    || typeof value.queuedAt !== "string") {
    throw new Error("An offline scan record is unreadable. Keep this page open and ask an administrator for help.");
  }

  const status = value.status === "needs_attention" || value.status === "confirmed"
    ? value.status
    : "pending";
  return {
    queueId: typeof value.queueId === "string" ? value.queueId : createId(),
    idempotencyKey: typeof value.idempotencyKey === "string" ? value.idempotencyKey : createId(),
    ownerKey: typeof value.ownerKey === "string" ? value.ownerKey : `legacy:${value.eventId}`,
    eventId: value.eventId,
    token: value.token,
    deviceId: value.deviceId,
    queuedAt: value.queuedAt,
    status,
    attempts: typeof value.attempts === "number" && Number.isInteger(value.attempts) ? value.attempts : 0,
    message: typeof value.message === "string" ? value.message : null,
    resolvedAt: typeof value.resolvedAt === "string" ? value.resolvedAt : null,
  };
}

function readAllOfflineQueue() {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem(queueKey);
  if (!raw) return [];

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("The offline scan queue could not be read. Do not clear browser data until the scans are recovered.");
  }
  if (!Array.isArray(value)) {
    throw new Error("The offline scan queue has an invalid format. Do not clear browser data until the scans are recovered.");
  }

  const queue = value.map(parseQueueItem);
  if (queue.some((item, index) => {
    const rawItem = value[index];
    return !isRecord(rawItem) || typeof rawItem.queueId !== "string" || typeof rawItem.idempotencyKey !== "string";
  })) {
    writeQueue(queue);
  }
  return queue;
}

function writeQueue(queue: QueuedCheckIn[]) {
  window.localStorage.setItem(queueKey, JSON.stringify(queue));
  window.dispatchEvent(new CustomEvent(offlineCheckInQueueEvent));
}

function trimResolved(queue: QueuedCheckIn[]) {
  const unresolved = queue.filter((item) => item.status !== "confirmed");
  const confirmed = queue.filter((item) => item.status === "confirmed").slice(-20);
  return [...unresolved, ...confirmed];
}

export function readOfflineQueue(ownerKey: string, eventId: string) {
  return readAllOfflineQueue().filter((item) =>
    item.eventId === eventId && (item.ownerKey === ownerKey || item.ownerKey === `legacy:${eventId}`),
  );
}

export function queueOfflineCheckIn(item: Omit<QueuedCheckIn, "status" | "attempts" | "message" | "resolvedAt">) {
  if (typeof window === "undefined") throw new Error("Offline scans can only be saved in a browser.");
  const queue = readAllOfflineQueue();
  if (queue.some((queued) => queued.idempotencyKey === item.idempotencyKey)) return;
  const unresolvedCount = queue.filter((queued) => queued.status !== "confirmed").length;
  if (unresolvedCount >= 500) {
    throw new Error("The offline scan queue is full. Resolve or dismiss pending scans before scanning more guests offline.");
  }
  queue.push({ ...item, status: "pending", attempts: 0, message: null, resolvedAt: null });
  writeQueue(trimResolved(queue));
}

function getMatchingIndexes(queue: QueuedCheckIn[], ownerKey: string, eventId: string, onlyQueueId?: string) {
  return queue
    .map((item, index) => ({ item, index }))
    .filter(({ item }) =>
      item.eventId === eventId
      && (item.ownerKey === ownerKey || item.ownerKey === `legacy:${eventId}`)
      && item.status === "pending"
      && (!onlyQueueId || item.queueId === onlyQueueId),
    );
}

export async function syncOfflineCheckIns(
  ownerKey: string,
  eventId: string,
  deviceId: string,
  onlyQueueId?: string,
): Promise<OfflineCheckInSyncReport> {
  if (typeof window === "undefined" || !navigator.onLine) {
    return { confirmed: 0, needsAttention: 0, pending: readOfflineQueue(ownerKey, eventId).filter((item) => item.status === "pending").length };
  }

  const queue = readAllOfflineQueue();
  const matching = getMatchingIndexes(queue, ownerKey, eventId, onlyQueueId);
  for (const { item, index } of matching) {
    let response: Response;
    let payload: unknown;
    try {
      response = await syncOfflineCheckIn({
        eventId: item.eventId,
        token: item.token,
        idempotencyKey: item.idempotencyKey,
        deviceId: item.deviceId || deviceId,
      });
      payload = await response.json();
    } catch {
      queue[index] = {
        ...item,
        attempts: item.attempts + 1,
        message: "Couldn’t confirm this scan. It remains pending and will retry when connected.",
      };
      continue;
    }

    const responseResult = isRecord(payload) && typeof payload.result === "string" ? payload.result : "";
    const responseMessage = isRecord(payload) && typeof payload.message === "string" ? payload.message : "";
    if (response.ok && responseResult === "checked_in") {
      queue[index] = {
        ...item,
        token: "",
        status: "confirmed",
        message: responseMessage || "The server confirmed this check-in.",
        resolvedAt: new Date().toISOString(),
      };
    } else if (response.status >= 500 || response.status === 408 || response.status === 429) {
      queue[index] = {
        ...item,
        attempts: item.attempts + 1,
        message: responseMessage || "Couldn’t confirm this scan. It remains pending and will retry.",
      };
    } else {
      queue[index] = {
        ...item,
        token: "",
        status: "needs_attention",
        message: responseMessage || "The server did not accept this scan. Review it and dismiss when resolved.",
        resolvedAt: new Date().toISOString(),
      };
    }
  }

  const trimmedQueue = trimResolved(queue);
  writeQueue(trimmedQueue);
  const visible = trimmedQueue.filter((item) =>
    item.eventId === eventId && (item.ownerKey === ownerKey || item.ownerKey === `legacy:${eventId}`),
  );
  return {
    confirmed: matching.filter(({ index }) => queue[index].status === "confirmed").length,
    needsAttention: matching.filter(({ index }) => queue[index].status === "needs_attention").length,
    pending: visible.filter((item) => item.status === "pending").length,
  };
}

export function dismissOfflineCheckIn(ownerKey: string, eventId: string, queueId: string) {
  const queue = readAllOfflineQueue();
  const remaining = queue.filter((item) =>
    !(item.queueId === queueId
      && item.eventId === eventId
      && (item.ownerKey === ownerKey || item.ownerKey === `legacy:${eventId}`)),
  );
  writeQueue(remaining);
}
