export type JsonObject = Record<string, unknown>;

export function createCheckInId() {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) throw new Error("Secure random IDs are unavailable in this browser.");
  if (typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID();

  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function apiRequest(path: string, init?: RequestInit): Promise<Response> {
  return fetch(path, init);
}

export async function apiJson<T>(path: string, init?: RequestInit): Promise<{ response: Response; payload: T }> {
  const response = await apiRequest(path, init);
  return { response, payload: await response.json() as T };
}

function apiPostResponse(path: string, body: JsonObject, init: RequestInit = {}): Promise<Response> {
  return apiRequest(path, {
    ...init,
    method: init.method ?? "POST",
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
    },
    body: JSON.stringify(body),
  });
}

export async function apiPost<T>(path: string, body: JsonObject, init: RequestInit = {}): Promise<{ response: Response; payload: T }> {
  const response = await apiPostResponse(path, body, init);
  return { response, payload: await response.json() as T };
}

export function validateCheckIn(body: JsonObject, init: RequestInit = {}): Promise<Response> {
  return apiPostResponse("/api/check-in/validate", body, init);
}

export async function validateCheckInWithRetry(
  body: JsonObject,
  onRetry?: () => void,
): Promise<Response> {
  const retryDelays = [300, 800];

  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new Error("The device is offline.");
    }

    try {
      const response = await apiPostResponse("/api/check-in/validate", body, {
        signal: AbortSignal.timeout(6_000),
        cache: "no-store",
      });
      if (response.status < 500 || attempt === retryDelays.length) return response;
    } catch (error) {
      if (attempt === retryDelays.length) throw error;
    }

    onRetry?.();
    await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
  }

  throw new Error("The check-in could not be confirmed.");
}

export function searchCheckIns(eventId: string, query: string, init: RequestInit = {}): Promise<Response> {
  return apiRequest(
    `/api/check-in/search?event=${encodeURIComponent(eventId)}&q=${encodeURIComponent(query)}`,
    init,
  );
}

export function pairMobileCheckIn(pairingToken: string): Promise<Response> {
  return apiPostResponse("/api/check-in/pair", { pairingToken });
}

export function endMobileCheckIn(): Promise<Response> {
  return apiRequest("/api/check-in/mobile-session", { method: "DELETE" });
}

export function getScannerAccesses(eventId: string, init: RequestInit = {}): Promise<Response> {
  return apiRequest(
    `/api/check-in/pairing?eventId=${encodeURIComponent(eventId)}`,
    { cache: "no-store", ...init },
  );
}

export function createScannerPairing(eventId: string, deviceName: string): Promise<Response> {
  return apiPostResponse("/api/check-in/pairing", { eventId, deviceName });
}

export function revokeScannerAccess(accessId: string): Promise<Response> {
  return apiPostResponse("/api/check-in/pairing", { accessId }, { method: "DELETE" });
}

export function syncOfflineCheckIn(body: JsonObject): Promise<Response> {
  return validateCheckInWithRetry(body);
}

export function syncOfflineGuest(body: JsonObject): Promise<Response> {
  return apiPostResponse("/api/guestlist/offline-sync", body, { cache: "no-store" });
}

export function getNotifications(init: RequestInit = {}): Promise<Response> {
  return apiRequest("/api/notifications", { cache: "no-store", ...init });
}

export function markNotificationsSeen(ids: string[]): Promise<Response> {
  return apiPostResponse("/api/notifications", { ids });
}

export function trackWebsiteAnalytics(path: string): Promise<Response> {
  return apiRequest("/api/website-analytics", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
    keepalive: true,
  });
}

export function downloadResource(url: string | URL, init: RequestInit = {}): Promise<Response> {
  return apiRequest(url.toString(), { cache: "no-store", ...init });
}

export function sendResendEmail(apiKey: string, from: string, body: JsonObject, init: RequestInit = {}): Promise<Response> {
  return apiRequest("https://api.resend.com/emails", {
    ...init,
    method: init.method ?? "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
    body: JSON.stringify({ from, ...body }),
  });
}

