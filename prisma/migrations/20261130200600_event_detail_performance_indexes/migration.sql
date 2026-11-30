CREATE INDEX IF NOT EXISTS "AttendanceLog_eventId_action_idx"
ON "AttendanceLog"("eventId", "action");

CREATE INDEX IF NOT EXISTS "RegistrationAnswer_questionId_idx"
ON "RegistrationAnswer"("questionId");
