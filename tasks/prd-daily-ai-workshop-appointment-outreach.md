# PRD: Daily AI Workshop Appointment Outreach

## Introduction

Add a bot-scoped daily outreach workflow that uses an AI voice agent to call customers before their workshop maintenance date, offer available appointment times from Google Calendar, and book appointments through a controlled call queue. The MVP uses CSV import for customer and maintenance data, Vapi plus Twilio for real test calls, and local automation state to prevent duplicate calls and track outcomes.

This feature should fit the existing organization and bot workspace model. Each bot can have its own workflow configuration, assistant, phone number, retry rules, call limits, and schedule.

## Goals

- Import test customer maintenance data from CSV without requiring the future workshop API.
- Allow a user to manually run the outreach workflow and also configure a daily cron-style schedule.
- Create call jobs only for eligible customers who are due soon and not already booked.
- Dispatch calls gradually using configurable concurrency and rate limits.
- Use Vapi plus Twilio to place real outbound test calls.
- Use Google Calendar as the MVP appointment availability and booking source.
- Store local automation state for attempts, outcomes, bookings, retries, and audit history.
- Keep the schema ready for future workflow types beyond maintenance outreach.

## User Stories

### US-001: Configure Maintenance Outreach Workflow

**Description:** As an admin, I want to configure a maintenance outreach workflow for a specific bot so that each bot can run a different automated calling flow.

**Acceptance Criteria:**
- [ ] Add a bot-scoped workflow configuration for `maintenance_appointment_outreach`.
- [ ] Configuration includes status, trigger mode, daily run time, timezone, enabled weekdays, allowed call window, days before due, max concurrent calls, max calls per minute, max attempts, retry delay, Google Calendar ID, Vapi assistant ID, and Vapi/Twilio phone number ID.
- [ ] Workflow can be enabled, disabled, or left in draft.
- [ ] Schema supports future workflow types without hard-coding only maintenance outreach globally.
- [ ] Typecheck passes.
- [ ] Verify in browser using dev-browser skill.

### US-002: Import Maintenance Customers From CSV

**Description:** As an operator, I want to upload a CSV of customers due for maintenance so that the MVP can run without the future workshop API.

**Acceptance Criteria:**
- [ ] CSV import accepts customer ID, customer name, phone, vehicle, plate, maintenance due date, maintenance reason, preferred workshop, and optional notes.
- [ ] Import validates required fields and phone format.
- [ ] Phone numbers must be normalized or rejected if not in E.164 format.
- [ ] Import detects duplicate maintenance events using an idempotency key.
- [ ] Imported records are associated with the current bot.
- [ ] Import result shows created, skipped, duplicate, and invalid row counts.
- [ ] Typecheck passes.
- [ ] Verify in browser using dev-browser skill.

### US-003: Determine Daily Eligibility

**Description:** As the system, I want to identify customers who should be called today so that only relevant customers enter the call queue.

**Acceptance Criteria:**
- [ ] Eligibility uses the workflow `daysBeforeDue` setting.
- [ ] Customer is eligible only if the maintenance due date is within the configured threshold.
- [ ] Customer is skipped if already booked for the same maintenance event.
- [ ] Customer is skipped if marked do-not-call for the same maintenance event.
- [ ] Customer is skipped if an active or pending call job already exists for the same maintenance event.
- [ ] Customer is skipped if max attempts have been reached.
- [ ] Eligibility generation is idempotent and does not create duplicate jobs when run multiple times.
- [ ] Typecheck passes.

### US-004: Run Workflow Manually

**Description:** As an operator, I want a manual run button so that I can test or trigger the daily workflow on demand.

**Acceptance Criteria:**
- [ ] Workflow page has a "Run now" action.
- [ ] Run action creates eligible call jobs without immediately flooding all calls.
- [ ] Run result shows how many customers were eligible, skipped, and queued.
- [ ] Manual run respects the same eligibility rules as the scheduled run.
- [ ] Typecheck passes.
- [ ] Verify in browser using dev-browser skill.

### US-005: Scheduled Daily Run

**Description:** As an admin, I want the workflow to run automatically every day at a configured time so that maintenance outreach happens without manual work.

**Acceptance Criteria:**
- [ ] Workflow supports a cron-style daily schedule.
- [ ] Schedule uses the workflow timezone.
- [ ] Schedule respects enabled weekdays.
- [ ] Scheduled run creates call jobs using the same eligibility logic as manual run.
- [ ] Scheduled run does not start calls directly beyond dispatcher limits.
- [ ] Typecheck passes.

### US-006: Dispatch Calls With Limits

**Description:** As the system, I want to start only a controlled number of calls at a time so that we do not overload Vapi, Twilio, or customers.

**Acceptance Criteria:**
- [ ] Dispatcher reads pending call jobs for the current bot/workflow.
- [ ] Dispatcher enforces `maxConcurrentCalls`.
- [ ] Dispatcher enforces `maxCallsPerMinute`.
- [ ] Dispatcher only starts calls during the configured allowed call window.
- [ ] Dispatcher marks jobs as dialing before requesting the provider call.
- [ ] Dispatcher saves provider call ID after Vapi accepts the request.
- [ ] Failed provider requests are stored as failed attempts and are eligible for retry when allowed.
- [ ] Typecheck passes.

### US-007: Place Real Outbound Calls Through Vapi/Twilio

**Description:** As an operator, I want the system to place real test calls through Vapi and Twilio so that we can validate the actual voice flow.

**Acceptance Criteria:**
- [ ] Workflow uses the selected Vapi assistant ID.
- [ ] Workflow uses the selected Vapi/Twilio phone number ID.
- [ ] Outbound call payload includes customer name, phone, vehicle, maintenance reason, preferred workshop, and maintenance due date.
- [ ] App prevents calls to records with invalid phone numbers.
- [ ] Test calls can be made to approved Mexican test numbers in E.164 format.
- [ ] Typecheck passes.

### US-008: Read Google Calendar Availability

**Description:** As the AI agent, I want to retrieve available appointment times from Google Calendar so that I can offer real appointment options to the customer.

**Acceptance Criteria:**
- [ ] Add a backend tool/function `getAvailableSlots`.
- [ ] Tool accepts workflow ID, customer or maintenance event ID, date range, and optional preferred workshop.
- [ ] Tool reads availability from the configured Google Calendar.
- [ ] Tool returns a limited list of slots suitable for voice conversation.
- [ ] Tool does not expose raw calendar implementation details to the AI assistant.
- [ ] Errors are saved and returned in a safe message that the assistant can handle.
- [ ] Typecheck passes.

### US-009: Reserve Appointment In Google Calendar

**Description:** As the AI agent, I want to reserve a selected appointment slot so that the customer is booked only after the calendar confirms it.

**Acceptance Criteria:**
- [ ] Add a backend tool/function `reserveAppointment`.
- [ ] Tool verifies the selected slot is still available before booking.
- [ ] Tool creates the Google Calendar event or reservation.
- [ ] Tool stores a local appointment mirror with external calendar event ID.
- [ ] Tool marks the maintenance event as booked only after Google Calendar booking succeeds.
- [ ] Tool marks the related call job as booked.
- [ ] Tool prevents duplicate booking for the same maintenance event.
- [ ] Typecheck passes.

### US-010: Receive Vapi Webhooks

**Description:** As the system, I want to receive call events from Vapi so that call jobs and attempts reflect the real call lifecycle.

**Acceptance Criteria:**
- [ ] Add webhook endpoint for Vapi call events.
- [ ] Webhook verifies request authenticity when provider support is configured.
- [ ] Webhook stores call started, answered, ended, failed, transcript, recording URL, and summary events when available.
- [ ] Webhook updates call attempt status.
- [ ] Webhook updates call job status to completed, failed, no answer, booked, rejected, or needs human when determinable.
- [ ] Webhook handles duplicate provider events idempotently.
- [ ] Typecheck passes.

### US-011: Retry Failed Or Unanswered Calls

**Description:** As the system, I want to retry customers who did not answer so that the workflow can complete without manual tracking.

**Acceptance Criteria:**
- [ ] Retry rules use workflow `maxAttempts` and `retryDelay`.
- [ ] No-answer and provider-failed outcomes can be retried if attempts remain.
- [ ] Rejected, booked, do-not-call, and needs-human outcomes are not automatically retried.
- [ ] Next retry time is stored per call job.
- [ ] Dispatcher ignores jobs whose retry time is in the future.
- [ ] Typecheck passes.

### US-012: Monitor Outreach Status

**Description:** As an operator, I want a dashboard showing queued, active, completed, booked, failed, and needs-human calls so that I can supervise the workflow.

**Acceptance Criteria:**
- [ ] Dashboard is scoped to the selected bot.
- [ ] Dashboard shows counts for pending, dialing, in progress, booked, no answer, failed, rejected, and needs human.
- [ ] Dashboard lists recent call attempts with customer, phone, status, attempt number, and last update time.
- [ ] Dashboard includes pause/resume controls for the workflow.
- [ ] Dashboard links to appointment records created by the workflow.
- [ ] Typecheck passes.
- [ ] Verify in browser using dev-browser skill.

## Functional Requirements

- FR-1: The system must store outreach workflow configuration per bot.
- FR-2: The first supported workflow type must be `maintenance_appointment_outreach`.
- FR-3: The workflow model must allow future workflow types without requiring a global rewrite.
- FR-4: The system must support CSV import as the MVP data source.
- FR-5: The CSV importer must validate required fields and phone format before creating records.
- FR-6: The system must store customers, vehicles, and maintenance events locally for MVP operation.
- FR-7: The system must store local call jobs, call attempts, call events, and appointments.
- FR-8: The system must support both manual run and scheduled daily run.
- FR-9: Manual and scheduled runs must use the same eligibility rules.
- FR-10: Eligibility must use configurable days before maintenance due.
- FR-11: The system must not create duplicate call jobs for the same maintenance event and workflow.
- FR-12: The dispatcher must enforce configurable concurrent call and calls-per-minute limits.
- FR-13: The dispatcher must respect allowed calling windows and enabled weekdays.
- FR-14: The dispatcher must place outbound calls through Vapi using the selected assistant and phone number.
- FR-15: The system must support real test calls through Twilio-backed Vapi phone numbers.
- FR-16: The AI agent must receive customer and maintenance context for the call.
- FR-17: The AI agent must use a backend tool to read appointment availability.
- FR-18: The MVP appointment availability source must be Google Calendar.
- FR-19: The AI agent must use a backend tool to reserve appointments.
- FR-20: The system must save Google Calendar event IDs on local appointment records.
- FR-21: The system must mark a maintenance event as booked only after Google Calendar reservation succeeds.
- FR-22: Vapi webhooks must update call attempts and jobs idempotently.
- FR-23: Retry behavior must be controlled by workflow settings.
- FR-24: The dashboard must expose workflow status, call queue state, and outcomes.
- FR-25: The system must keep enough local state to avoid calling already booked customers even when the future external API is introduced.

## Non-Goals

- No external workshop API integration in the MVP.
- No Dataverse integration in the MVP.
- No full calendar UI or drag-and-drop calendar management.
- No complex multi-location capacity planning beyond the configured Google Calendar source.
- No automatic buying of phone numbers.
- No uncontrolled bulk call launch.
- No generic workflow builder UI in the MVP.
- No replacement of the existing workshop tracking application.
- No production-scale campaign analytics in the MVP.

## Design Considerations

- Add this as a new operational area in the dashboard, likely named "Outreach" or "Voice Outreach".
- Keep the first screen operational, not marketing-oriented.
- Reuse the existing organization switcher and bot selector.
- The workflow page should make status obvious: draft, enabled, paused, running, or disabled.
- CSV import should show clear row-level validation errors.
- Call queue controls should make it difficult to accidentally start too many calls.
- Calendar configuration should be simple: Google Calendar connection, calendar ID, timezone, and slot search range.

## Technical Considerations

- The app already has bot-scoped data patterns and Vapi credential handling.
- The backend should store operational state locally even after a future external API is connected.
- Use idempotency keys for maintenance events, call jobs, call attempts, webhook events, and appointments.
- Suggested idempotency key for jobs: `botId + workflowId + maintenanceEventId`.
- Suggested idempotency key for imported maintenance event: `source + customerExternalId + vehicleIdentifier + dueDate`.
- Google Calendar should be behind internal functions such as `getAvailableSlots` and `reserveAppointment` so the future workshop calendar API can replace it later.
- Vapi webhooks should be handled through a public API route or backend endpoint that can update Convex state.
- Scheduled execution can use the platform's cron/scheduled function mechanism. Manual execution should call the same backend logic.
- The dispatcher should be separate from eligibility generation:
  - Eligibility run creates pending call jobs.
  - Dispatcher starts a limited number of pending jobs.
- Local appointment records should mirror Google Calendar event IDs and should not be treated as the only source of truth for external calendar state.

## Success Metrics

- Operator can import a CSV and queue eligible customers in under 5 minutes.
- System can place a real Vapi/Twilio test call to an approved Mexican test number.
- Agent can retrieve Google Calendar availability during a call.
- Agent can create a Google Calendar appointment and store the external event ID locally.
- No duplicate call jobs are created when manual run is clicked multiple times.
- No customer is called after being marked booked for the same maintenance event.
- Dispatcher never exceeds configured concurrent call limit during testing.
- At least 90 percent of provider webhook events are matched to an existing call attempt in test runs.

## Open Questions

- Which Google account or workspace calendar should be used for MVP testing?
- Should Google Calendar authentication be per organization, per bot, or global for the MVP?
- Should appointment slots be inferred from free/busy availability or from pre-created slot events?
- What exact Mexican test phone numbers are approved for real calls?
- What should the default allowed call window be?
- Should needs-human outcomes create a task inside this app, or only show in the dashboard for MVP?
- Should call transcripts and recordings be retained indefinitely or expire after a configured period?
