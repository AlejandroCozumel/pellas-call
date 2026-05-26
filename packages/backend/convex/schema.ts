import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  plugins: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    service: v.union(v.literal("vapi"), v.literal("google_calendar")),
    secretName: v.string(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_bot_id_and_service", ["botId", "service"]),
  conversations: defineTable({
    threadId: v.string(),
    organizationId: v.string(),
    botId: v.id("bots"),
    contactSessionId: v.id("contactSessions"),
    source: v.optional(
      v.union(v.literal("widget"), v.literal("whatsapp"), v.literal("voice")),
    ),
    externalContactId: v.optional(v.string()),
    externalThreadId: v.optional(v.string()),
    customerServiceWindowExpiresAt: v.optional(v.number()),
    lastCustomerMessageAt: v.optional(v.number()),
    status: v.union(
      v.literal("unresolved"),
      v.literal("escalated"),
      v.literal("resolved"),
    ),
    escalationMarkerSaved: v.optional(v.boolean()),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_bot_id_and_source", ["botId", "source"])
    .index("by_contact_session_id", ["contactSessionId"])
    .index("by_thread_id", ["threadId"])
    .index("by_external_thread_id", ["externalThreadId"])
    .index("by_status_and_organization_id", ["status", "organizationId"])
    .index("by_status_and_bot_id", ["status", "botId"])
    .index("by_status_and_bot_id_and_source", ["status", "botId", "source"]),

  contactSessions: defineTable({
    name: v.string(),
    email: v.optional(v.string()),
    phoneNumber: v.optional(v.string()),
    organizationId: v.string(),
    botId: v.id("bots"),
    source: v.optional(
      v.union(v.literal("widget"), v.literal("whatsapp"), v.literal("voice")),
    ),
    externalContactId: v.optional(v.string()),
    expiresAt: v.number(),
    metadata: v.optional(
      v.object({
        userAgent: v.optional(v.string()),
        language: v.optional(v.string()),
        languages: v.optional(v.string()),
        platform: v.optional(v.string()),
        vendor: v.optional(v.string()),
        screenResolution: v.optional(v.string()),
        timezoneOffset: v.optional(v.number()),
        timezone: v.optional(v.string()),
        cookieEnabled: v.optional(v.boolean()),
        referrer: v.optional(v.string()),
        currentUrl: v.optional(v.string()),
        utmSource: v.optional(v.string()),
      }),
    ),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_bot_id_and_external_contact_id", ["botId", "externalContactId"])
    .index("by_expires_at", ["expiresAt"]),
  appearanceSettings: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    avatarStyle: v.string(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"]),
  users: defineTable({
    name: v.string(),
  }),
  bots: defineTable({
    organizationId: v.string(),
    name: v.string(),
    slug: v.string(),
    description: v.optional(v.string()),
    createdBy: v.string(),
    isArchived: v.boolean(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_organization_id_and_slug", ["organizationId", "slug"]),
  botMemberships: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    userId: v.string(),
    role: v.union(v.literal("admin"), v.literal("member")),
    permissions: v.optional(v.array(v.string())),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_user_id", ["userId"])
    .index("by_organization_id_and_user_id", ["organizationId", "userId"])
    .index("by_bot_id_and_user_id", ["botId", "userId"]),
  userSelections: defineTable({
    organizationId: v.string(),
    userId: v.string(),
    currentBotId: v.optional(v.id("bots")),
  }).index("by_organization_id_and_user_id", ["organizationId", "userId"]),
  outreachWorkflows: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    name: v.string(),
    type: v.literal("maintenance_appointment_outreach"),
    status: v.union(
      v.literal("draft"),
      v.literal("enabled"),
      v.literal("paused"),
      v.literal("disabled"),
    ),
    manualEnabled: v.boolean(),
    cronEnabled: v.boolean(),
    dailyRunTime: v.string(),
    timezone: v.string(),
    enabledWeekdays: v.array(
      v.union(
        v.literal("mon"),
        v.literal("tue"),
        v.literal("wed"),
        v.literal("thu"),
        v.literal("fri"),
        v.literal("sat"),
        v.literal("sun"),
      ),
    ),
    allowedCallStart: v.string(),
    allowedCallEnd: v.string(),
    daysBeforeDue: v.number(),
    maxConcurrentCalls: v.number(),
    maxCallsPerMinute: v.number(),
    maxAttempts: v.number(),
    retryDelayHours: v.number(),
    googleCalendarId: v.optional(v.string()),
    appointmentDurationMinutes: v.optional(v.number()),
    vapiAssistantId: v.optional(v.string()),
    vapiPhoneNumberId: v.optional(v.string()),
    requiredPhoneNumberProvider: v.optional(
      v.union(v.literal("twilio"), v.literal("any")),
    ),
    slotLookaheadDays: v.number(),
    slotsToOffer: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_bot_id_and_type", ["botId", "type"]),
  outreachAutomationRuns: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    workflowId: v.id("outreachWorkflows"),
    localDateKey: v.string(),
    trigger: v.union(v.literal("cron"), v.literal("manual")),
    status: v.union(v.literal("running"), v.literal("success"), v.literal("failed")),
    checkedCount: v.number(),
    queuedCount: v.number(),
    skippedCount: v.number(),
    dispatchStartedCount: v.optional(v.number()),
    dispatchFailedCount: v.optional(v.number()),
    error: v.optional(v.string()),
    startedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_workflow_id", ["workflowId"])
    .index("by_workflow_id_and_date", ["workflowId", "localDateKey"]),
  workshopCustomers: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    source: v.literal("csv"),
    externalCustomerId: v.string(),
    name: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_bot_id_and_external_customer_id", ["botId", "externalCustomerId"])
    .index("by_bot_id_and_phone", ["botId", "phone"]),
  customerVehicles: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    customerId: v.id("workshopCustomers"),
    vehicleKey: v.string(),
    vehicle: v.string(),
    plate: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_customer_id", ["customerId"])
    .index("by_customer_id_and_vehicle_key", ["customerId", "vehicleKey"]),
  maintenanceEvents: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    customerId: v.id("workshopCustomers"),
    vehicleId: v.id("customerVehicles"),
    importBatchId: v.optional(v.id("outreachImportBatches")),
    source: v.literal("csv"),
    idempotencyKey: v.string(),
    dueDate: v.number(),
    dueDateText: v.string(),
    reason: v.string(),
    preferredWorkshop: v.optional(v.string()),
    notes: v.optional(v.string()),
    appointmentStatus: v.union(
      v.literal("not_booked"),
      v.literal("booked"),
      v.literal("canceled"),
    ),
    outreachStatus: v.union(
      v.literal("not_queued"),
      v.literal("queued"),
      v.literal("completed"),
      v.literal("do_not_call"),
      v.literal("needs_human"),
    ),
    doNotCall: v.boolean(),
    bookedAt: v.optional(v.number()),
    externalAppointmentId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_bot_id_and_due_date", ["botId", "dueDate"])
    .index("by_bot_id_and_created_at", ["botId", "createdAt"])
    .index("by_bot_id_and_idempotency_key", ["botId", "idempotencyKey"])
    .index("by_customer_id", ["customerId"]),
  outreachImportBatches: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    filename: v.string(),
    totalRows: v.number(),
    createdCount: v.number(),
    duplicateCount: v.number(),
    invalidCount: v.number(),
    status: v.union(v.literal("completed"), v.literal("failed")),
    errors: v.array(
      v.object({
        rowNumber: v.number(),
        message: v.string(),
      }),
    ),
    createdAt: v.number(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_bot_id_and_created_at", ["botId", "createdAt"]),
  callJobs: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    workflowId: v.id("outreachWorkflows"),
    maintenanceEventId: v.id("maintenanceEvents"),
    customerId: v.id("workshopCustomers"),
    status: v.union(
      v.literal("pending"),
      v.literal("dialing"),
      v.literal("in_progress"),
      v.literal("completed"),
      v.literal("no_answer"),
      v.literal("failed"),
      v.literal("booked"),
      v.literal("rejected"),
      v.literal("needs_human"),
      v.literal("canceled"),
    ),
    scheduledFor: v.number(),
    attemptCount: v.number(),
    maxAttempts: v.number(),
    nextAttemptAt: v.optional(v.number()),
    providerCallId: v.optional(v.string()),
    outcome: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_bot_id_and_status", ["botId", "status"])
    .index("by_workflow_id", ["workflowId"])
    .index("by_workflow_id_and_status", ["workflowId", "status"])
    .index("by_maintenance_event_id", ["maintenanceEventId"])
    .index("by_scheduled_for", ["scheduledFor"]),
  callAttempts: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    workflowId: v.id("outreachWorkflows"),
    callJobId: v.id("callJobs"),
    maintenanceEventId: v.id("maintenanceEvents"),
    attemptNumber: v.number(),
    status: v.union(
      v.literal("dialing"),
      v.literal("in_progress"),
      v.literal("completed"),
      v.literal("no_answer"),
      v.literal("failed"),
      v.literal("booked"),
      v.literal("rejected"),
      v.literal("needs_human"),
    ),
    providerCallId: v.optional(v.string()),
    startedAt: v.optional(v.number()),
    endedAt: v.optional(v.number()),
    transcript: v.optional(v.string()),
    recordingUrl: v.optional(v.string()),
    summary: v.optional(v.string()),
    outcome: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_call_job_id", ["callJobId"])
    .index("by_provider_call_id", ["providerCallId"]),
  callEvents: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    callAttemptId: v.optional(v.id("callAttempts")),
    providerEventId: v.string(),
    providerCallId: v.optional(v.string()),
    eventType: v.string(),
    payload: v.string(),
    receivedAt: v.number(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_provider_event_id", ["providerEventId"])
    .index("by_provider_call_id", ["providerCallId"]),
  outreachAppointments: defineTable({
    organizationId: v.string(),
    botId: v.id("bots"),
    workflowId: v.id("outreachWorkflows"),
    maintenanceEventId: v.id("maintenanceEvents"),
    customerId: v.id("workshopCustomers"),
    callJobId: v.optional(v.id("callJobs")),
    externalAppointmentId: v.optional(v.string()),
    externalCalendarId: v.optional(v.string()),
    scheduledStartTime: v.number(),
    scheduledEndTime: v.number(),
    workshopId: v.optional(v.string()),
    status: v.union(
      v.literal("reserved"),
      v.literal("confirmed"),
      v.literal("canceled"),
    ),
    createdBy: v.union(v.literal("ai"), v.literal("operator")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_bot_id", ["botId"])
    .index("by_workflow_id", ["workflowId"])
    .index("by_maintenance_event_id", ["maintenanceEventId"])
    .index("by_external_appointment_id", ["externalAppointmentId"]),
});
