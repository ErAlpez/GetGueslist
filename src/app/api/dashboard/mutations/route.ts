import { getAccessFallbackHTTPStatus, isHTTPAccessFallbackError } from "next/dist/client/components/http-access-fallback/http-access-fallback";
import { getURLFromRedirectError } from "next/dist/client/components/redirect";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import * as attendeeActions from "@/app/dashboard/attendees/actions";
import * as billingActions from "@/app/dashboard/billing/actions";
import * as demoPlanActions from "@/app/dashboard/demo-plan/actions";
import * as demoRoleActions from "@/app/dashboard/demo-role/actions";
import * as eventActions from "@/app/dashboard/events/actions";
import * as deliveryActions from "@/app/dashboard/events/[eventId]/communications/actions";
import * as raffleActions from "@/app/dashboard/events/[eventId]/raffle/actions";
import * as feedbackActions from "@/app/dashboard/feedback/actions";
import * as fileActions from "@/app/dashboard/files/actions";
import * as planActions from "@/app/dashboard/admin/plans/actions";
import * as healthActions from "@/app/dashboard/admin/plans/health-actions";
import * as reviewActions from "@/app/dashboard/admin/plans/review-actions";
import * as workspaceActions from "@/app/dashboard/workspaces/actions";
import { BackgroundJobConfigurationError } from "@/lib/background-jobs";

type Mutation = (formData: FormData) => Promise<unknown>;
const initialPaddleActionState = { status: "idle" as const };

const mutations: Record<string, Mutation> = {
  "attendee-preview": (formData) => attendeeActions.previewGuestCsvImportAction(formData),
  "attendee-import": (formData) => attendeeActions.importGuestsFromCsvAction(formData),
  "attendee-register": (formData) => attendeeActions.registerAttendeeAction({}, formData),
  "billing-checkout": (formData) => billingActions.startPlanCheckoutAction(formData),
  "billing-cancel-checkout": (formData) => billingActions.cancelPendingPaddleCheckoutAction(initialPaddleActionState, formData),
  "billing-cancel-renewal": (formData) => billingActions.disablePaddleSubscriptionRenewalAction(initialPaddleActionState, formData),
  "billing-upgrade": (formData) => billingActions.upgradeStarterToMaxAction(initialPaddleActionState, formData),
  "demo-plan": (formData) => demoPlanActions.switchDemoPlanAction(formData),
  "demo-role": (formData) => demoRoleActions.switchDemoRoleAction(formData),
  "event-create": (formData) => eventActions.createEventAction({}, formData),
  "event-update": (formData) => eventActions.updateEventAction(
    String(formData.get("_eventId") ?? ""),
    String(formData.get("_expectedUpdatedAt") ?? ""),
    {},
    formData,
  ),
  "event-publish": (formData) => eventActions.publishEventAction(formData),
  "event-unpublish": (formData) => eventActions.unpublishEventAction(formData),
  "event-logo": (formData) => eventActions.saveEventLogoAction({}, formData),
  "event-attachment-upload": (formData) => eventActions.uploadEventAttachmentAction({}, formData),
  "event-attachment-delete": (formData) => eventActions.deleteEventAttachmentAction({}, formData),
  "event-registration-form": (formData) => eventActions.saveRegistrationFormAction({}, formData),
  "event-module": (formData) => eventActions.updateEventModuleAction({}, formData),
  "event-checkpoint-create": (formData) => eventActions.createEventCheckpointAction({}, formData),
  "event-checkpoint-update": (formData) => eventActions.updateEventCheckpointAction({}, formData),
  "event-checkpoint-delete": (formData) => eventActions.deleteEventCheckpointAction({}, formData),
  "event-invitations": (formData) => eventActions.sendEventInvitationsAction({}, formData),
  "event-archive": (formData) => eventActions.archiveEventAction(formData),
  "event-delete": (formData) => eventActions.deleteEventAction(formData),
  "event-duplicate": (formData) => eventActions.duplicateEventAction(formData),
  "raffle-draw": (formData) => raffleActions.drawRaffleWinnerAction(
    String(formData.get("eventId") ?? ""),
    String(formData.get("idempotencyKey") ?? ""),
  ),
  "raffle-reset": (formData) => raffleActions.resetRaffleAction(String(formData.get("eventId") ?? "")),
  "delivery-retry": (formData) => deliveryActions.retryAutomatedDeliveryAction(formData),
  "feedback-submit": (formData) => feedbackActions.submitFeedbackAction({}, formData),
  "workspace-file-upload": (formData) => fileActions.uploadWorkspaceFileAction({}, formData),
  "workspace-file-delete": (formData) => fileActions.deleteWorkspaceFileAction({}, formData),
  "plan-save": (formData) => planActions.savePlanAction({}, formData),
  "plan-workspace-update": (formData) => planActions.updateWorkspacePlanAction({}, formData),
  "plan-review-moderate": (formData) => reviewActions.moderatePlatformReviewAction(formData),
  "health-refresh": () => healthActions.refreshSystemHealthAction(),
  "workspace-switch": (formData) => workspaceActions.switchWorkspaceAction(formData),
};

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))
    ?.split(",")[0]
    .trim()
    .toLowerCase();
  const protocol = (request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.slice(0, -1))
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (!origin || !host || !protocol) return false;

  try {
    return new URL(origin).origin.toLowerCase() === `${protocol}://${host}`;
  } catch {
    return false;
  }
}

function response(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return response({ error: "This request was not accepted." }, 403);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return response({ error: "The submitted form could not be read." }, 400);
  }

  const operation = formData.get("_dashboardAction");
  if (typeof operation !== "string" || !Object.hasOwn(mutations, operation)) {
    return response({ error: "Choose a valid Dashboard action." }, 400);
  }

  try {
    const result = await mutations[operation](formData);
    return response({ result });
  } catch (error) {
    if (isRedirectError(error)) {
      return response({ redirectTo: getURLFromRedirectError(error), result: null });
    }
    if (isHTTPAccessFallbackError(error)) {
      return response({ error: "This Dashboard item is unavailable." }, getAccessFallbackHTTPStatus(error));
    }
    if (error instanceof BackgroundJobConfigurationError) {
      return response({ error: error.message }, 503);
    }
    console.error(`Dashboard mutation "${operation}" failed.`, error);
    return response({ error: "Could not complete the action. Please try again." }, 500);
  }
}
