ALTER TYPE "AutomatedEmailKind" ADD VALUE 'ATTENDANCE_CERTIFICATE';

CREATE TABLE "RaffleDrawRequest" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "winnerRegistrationId" TEXT NOT NULL,
  "remainingCount" INTEGER NOT NULL,
  "drawnAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RaffleDrawRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RaffleDrawRequest_eventId_idempotencyKey_key"
  ON "RaffleDrawRequest"("eventId", "idempotencyKey");
CREATE INDEX "RaffleDrawRequest_eventId_createdAt_idx"
  ON "RaffleDrawRequest"("eventId", "createdAt");

ALTER TABLE "RaffleDrawRequest"
  ADD CONSTRAINT "RaffleDrawRequest_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CheckinRequest" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "result" TEXT NOT NULL,
  "registrationId" TEXT NOT NULL,
  "checkpointId" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CheckinRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CheckinRequest_workspaceId_idempotencyKey_key"
  ON "CheckinRequest"("workspaceId", "idempotencyKey");
CREATE INDEX "CheckinRequest_expiresAt_idx"
  ON "CheckinRequest"("expiresAt");

ALTER TABLE "CheckinRequest"
  ADD CONSTRAINT "CheckinRequest_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CheckinRequest_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
