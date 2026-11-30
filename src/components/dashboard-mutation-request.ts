"use client";

export async function postDashboardMutation(operation: string, formData = new FormData()): Promise<unknown> {
  formData.set("_dashboardAction", operation);
  const response = await fetch("/api/dashboard/mutations", { method: "POST", body: formData });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The server returned an unreadable response.");
  }

  if (!response.ok) {
    const message = typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
      ? payload.error
      : "Could not complete the action. Please try again.";
    throw new Error(message);
  }
  return payload;
}
