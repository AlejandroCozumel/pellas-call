import { ConvexError, v } from "convex/values";
import { action, mutation, query } from "../_generated/server";
import { internal } from "../_generated/api";
import { isOrganizationAdmin, requireCurrentBot, requireIdentity } from "../lib/botContext";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

const dayMs = 24 * 60 * 60 * 1000;

const weekdayValidator = v.union(
  v.literal("mon"),
  v.literal("tue"),
  v.literal("wed"),
  v.literal("thu"),
  v.literal("fri"),
  v.literal("sat"),
  v.literal("sun"),
);

const workflowConfigValidator = v.object({
  name: v.string(),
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
  enabledWeekdays: v.array(weekdayValidator),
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
});

const csvMaintenanceRowValidator = v.object({
  customerId: v.string(),
  customerName: v.string(),
  phone: v.string(),
  email: v.optional(v.string()),
  vehicle: v.string(),
  plate: v.optional(v.string()),
  maintenanceDueDate: v.string(),
  maintenanceReason: v.string(),
  preferredWorkshop: v.optional(v.string()),
  notes: v.optional(v.string()),
});

const defaultWorkflowConfig = {
  name: "Maintenance Appointment Outreach",
  status: "draft" as const,
  manualEnabled: true,
  cronEnabled: false,
  dailyRunTime: "08:00",
  timezone: "America/Managua",
  enabledWeekdays: ["mon", "tue", "wed", "thu", "fri"] as Array<
    "mon" | "tue" | "wed" | "thu" | "fri"
  >,
  allowedCallStart: "08:30",
  allowedCallEnd: "17:00",
  daysBeforeDue: 21,
  maxConcurrentCalls: 3,
  maxCallsPerMinute: 5,
  maxAttempts: 3,
  retryDelayHours: 24,
  appointmentDurationMinutes: 60,
  requiredPhoneNumberProvider: "twilio" as const,
  slotLookaheadDays: 14,
  slotsToOffer: 3,
};

type DispatchClaimedCall = {
  job: Doc<"callJobs">;
  attemptId: Id<"callAttempts">;
  customer: Doc<"workshopCustomers">;
  maintenanceEvent: Doc<"maintenanceEvents">;
  vehicle: Doc<"customerVehicles"> | null;
  assistantId: string;
  phoneNumberId: string;
};

type DispatchBatch = {
  claimed: DispatchClaimedCall[];
  skippedReason: "capacity_reached" | null;
};

type DispatchPendingCallsResult = {
  requestedLimit: number;
  startedCount: number;
  failedCount: number;
  skippedReason: string | null;
  results: Array<{
    callJobId: Id<"callJobs">;
    providerCallId: string | null;
    status: "started" | "failed";
    message?: string;
  }>;
};

const normalizeOptional = (value?: string) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const normalizeKey = (value: string) =>
  value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const dateKey = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);

const validatePhone = (phone: string) => /^\+[1-9]\d{7,14}$/.test(phone.trim());

const emptyJobCounts = () => ({
  pending: 0,
  dialing: 0,
  inProgress: 0,
  completed: 0,
  noAnswer: 0,
  failed: 0,
  booked: 0,
  rejected: 0,
  needsHuman: 0,
  canceled: 0,
});

const incrementJobCount = (
  counts: ReturnType<typeof emptyJobCounts>,
  status: Doc<"callJobs">["status"],
) => {
  if (status === "in_progress") counts.inProgress += 1;
  else if (status === "no_answer") counts.noAnswer += 1;
  else if (status === "needs_human") counts.needsHuman += 1;
  else counts[status] += 1;
};

const ensureDefaultWorkflowRecord = async (
  ctx: MutationCtx,
  args: {
    orgId: string;
    bot: Doc<"bots">;
  },
) => {
  const existing = await ctx.db
    .query("outreachWorkflows")
    .withIndex("by_bot_id_and_type", (q) =>
      q.eq("botId", args.bot._id).eq("type", "maintenance_appointment_outreach"),
    )
    .unique();

  if (existing) {
    return existing._id;
  }

  const now = Date.now();
  return await ctx.db.insert("outreachWorkflows", {
    organizationId: args.orgId,
    botId: args.bot._id,
    type: "maintenance_appointment_outreach",
    ...defaultWorkflowConfig,
    createdAt: now,
    updatedAt: now,
  });
};

export const getWorkflow = query({
  args: {},
  handler: async (ctx) => {
    const { bot } = await requireCurrentBot(ctx);
    const workflow = await ctx.db
      .query("outreachWorkflows")
      .withIndex("by_bot_id_and_type", (q) =>
        q.eq("botId", bot._id).eq("type", "maintenance_appointment_outreach"),
      )
      .unique();

    return workflow ?? null;
  },
});

export const ensureDefaultWorkflow = mutation({
  args: {},
  handler: async (ctx) => {
    const { orgId, bot } = await requireCurrentBot(ctx);
    return await ensureDefaultWorkflowRecord(ctx, { orgId, bot });
  },
});

export const configureVapiCallSettings = mutation({
  args: {
    vapiAssistantId: v.string(),
    vapiPhoneNumberId: v.string(),
  },
  handler: async (ctx, args) => {
    const vapiAssistantId = normalizeOptional(args.vapiAssistantId);
    const vapiPhoneNumberId = normalizeOptional(args.vapiPhoneNumberId);

    if (!vapiAssistantId || !vapiPhoneNumberId) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Choose a Vapi assistant and Twilio phone number.",
      });
    }

    const { orgId, bot } = await requireCurrentBot(ctx);
    const workflowId = await ensureDefaultWorkflowRecord(ctx, { orgId, bot });

    await ctx.db.patch(workflowId, {
      vapiAssistantId,
      vapiPhoneNumberId,
      requiredPhoneNumberProvider: "twilio",
      updatedAt: Date.now(),
    });

    return workflowId;
  },
});

export const upsertWorkflow = mutation({
  args: workflowConfigValidator,
  handler: async (ctx, args) => {
    const { orgId, bot } = await requireCurrentBot(ctx);
    const existing = await ctx.db
      .query("outreachWorkflows")
      .withIndex("by_bot_id_and_type", (q) =>
        q.eq("botId", bot._id).eq("type", "maintenance_appointment_outreach"),
      )
      .unique();
    const now = Date.now();

    const nextWorkflow = {
      organizationId: orgId,
      botId: bot._id,
      type: "maintenance_appointment_outreach" as const,
      ...args,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, nextWorkflow);
      return existing._id;
    }

    return await ctx.db.insert("outreachWorkflows", {
      ...nextWorkflow,
      createdAt: now,
    });
  },
});

export const importMaintenanceRows = mutation({
  args: {
    filename: v.string(),
    rows: v.array(csvMaintenanceRowValidator),
  },
  handler: async (ctx, args) => {
    const { orgId, bot } = await requireCurrentBot(ctx);

    if (args.rows.length === 0) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "CSV file has no rows to import.",
      });
    }

    if (args.rows.length > 1000) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Import up to 1,000 rows at a time.",
      });
    }

    await ensureDefaultWorkflowRecord(ctx, { orgId, bot });

    const now = Date.now();
    const importBatchId = await ctx.db.insert("outreachImportBatches", {
      organizationId: orgId,
      botId: bot._id,
      filename: args.filename,
      totalRows: args.rows.length,
      createdCount: 0,
      duplicateCount: 0,
      invalidCount: 0,
      status: "completed",
      errors: [],
      createdAt: now,
    });

    let createdCount = 0;
    let duplicateCount = 0;
    const errors: Array<{ rowNumber: number; message: string }> = [];

    for (const [index, rawRow] of args.rows.entries()) {
      const rowNumber = index + 2;
      const externalCustomerId = rawRow.customerId.trim();
      const customerName = rawRow.customerName.trim();
      const phone = rawRow.phone.trim();
      const vehicle = rawRow.vehicle.trim();
      const plate = normalizeOptional(rawRow.plate);
      const dueDateText = rawRow.maintenanceDueDate.trim();
      const reason = rawRow.maintenanceReason.trim();
      const preferredWorkshop = normalizeOptional(rawRow.preferredWorkshop);
      const notes = normalizeOptional(rawRow.notes);
      const email = normalizeOptional(rawRow.email);

      if (!externalCustomerId || !customerName || !phone || !vehicle || !dueDateText || !reason) {
        errors.push({
          rowNumber,
          message:
            "Missing required fields. Required: customer_id, customer_name, phone, vehicle, maintenance_due_date, maintenance_reason.",
        });
        continue;
      }

      if (!validatePhone(phone)) {
        errors.push({
          rowNumber,
          message: `Invalid phone "${phone}". Use E.164 format, for example +525512345678.`,
        });
        continue;
      }

      const dueDate = Date.parse(dueDateText);
      if (!Number.isFinite(dueDate)) {
        errors.push({
          rowNumber,
          message: `Invalid maintenance_due_date "${dueDateText}". Use YYYY-MM-DD or ISO date format.`,
        });
        continue;
      }

      const vehicleKey = plate ? normalizeKey(plate) : normalizeKey(vehicle);
      if (!vehicleKey) {
        errors.push({
          rowNumber,
          message: "Vehicle or plate must contain letters or numbers.",
        });
        continue;
      }

      const idempotencyKey = [
        "csv",
        normalizeKey(externalCustomerId),
        vehicleKey,
        dateKey(dueDate),
      ].join(":");

      const existingMaintenanceEvent = await ctx.db
        .query("maintenanceEvents")
        .withIndex("by_bot_id_and_idempotency_key", (q) =>
          q.eq("botId", bot._id).eq("idempotencyKey", idempotencyKey),
        )
        .unique();

      if (existingMaintenanceEvent) {
        duplicateCount += 1;
        continue;
      }

      const existingCustomer = await ctx.db
        .query("workshopCustomers")
        .withIndex("by_bot_id_and_external_customer_id", (q) =>
          q.eq("botId", bot._id).eq("externalCustomerId", externalCustomerId),
        )
        .unique();

      const customerId = existingCustomer
        ? existingCustomer._id
        : await ctx.db.insert("workshopCustomers", {
            organizationId: orgId,
            botId: bot._id,
            source: "csv",
            externalCustomerId,
            name: customerName,
            phone,
            email,
            createdAt: now,
            updatedAt: now,
          });

      if (existingCustomer) {
        await ctx.db.patch(existingCustomer._id, {
          name: customerName,
          phone,
          email,
          updatedAt: now,
        });
      }

      const existingVehicle = await ctx.db
        .query("customerVehicles")
        .withIndex("by_customer_id_and_vehicle_key", (q) =>
          q.eq("customerId", customerId).eq("vehicleKey", vehicleKey),
        )
        .unique();

      const vehicleId = existingVehicle
        ? existingVehicle._id
        : await ctx.db.insert("customerVehicles", {
            organizationId: orgId,
            botId: bot._id,
            customerId,
            vehicleKey,
            vehicle,
            plate,
            createdAt: now,
            updatedAt: now,
          });

      if (existingVehicle) {
        await ctx.db.patch(existingVehicle._id, {
          vehicle,
          plate,
          updatedAt: now,
        });
      }

      await ctx.db.insert("maintenanceEvents", {
        organizationId: orgId,
        botId: bot._id,
        customerId,
        vehicleId,
        importBatchId,
        source: "csv",
        idempotencyKey,
        dueDate,
        dueDateText,
        reason,
        preferredWorkshop,
        notes,
        appointmentStatus: "not_booked",
        outreachStatus: "not_queued",
        doNotCall: false,
        createdAt: now,
        updatedAt: now,
      });
      createdCount += 1;
    }

    await ctx.db.patch(importBatchId, {
      createdCount,
      duplicateCount,
      invalidCount: errors.length,
      errors: errors.slice(0, 25),
      status: "completed",
    });

    return {
      importBatchId,
      totalRows: args.rows.length,
      createdCount,
      duplicateCount,
      invalidCount: errors.length,
      errors: errors.slice(0, 25),
    };
  },
});

export const runEligibilityNow = mutation({
  args: {},
  handler: async (ctx) => {
    const { orgId, bot } = await requireCurrentBot(ctx);
    const workflowId = await ensureDefaultWorkflowRecord(ctx, { orgId, bot });
    const workflow = await ctx.db.get(workflowId);

    if (!workflow) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Outreach workflow not found.",
      });
    }

    if (!workflow.manualEnabled) {
      throw new ConvexError({
        code: "FAILED_PRECONDITION",
        message: "Manual runs are disabled for this workflow.",
      });
    }

    const now = Date.now();
    const threshold = now + workflow.daysBeforeDue * dayMs;
    const events = await ctx.db
      .query("maintenanceEvents")
      .withIndex("by_bot_id_and_due_date", (q) =>
        q.eq("botId", bot._id).lte("dueDate", threshold),
      )
      .take(1000);

    let queuedCount = 0;
    let alreadyQueuedCount = 0;
    let alreadyBookedCount = 0;
    let doNotCallCount = 0;
    let terminalStatusCount = 0;

    for (const event of events) {
      if (event.appointmentStatus === "booked" || event.externalAppointmentId) {
        alreadyBookedCount += 1;
        continue;
      }

      if (event.doNotCall || event.outreachStatus === "do_not_call") {
        doNotCallCount += 1;
        continue;
      }

      if (
        event.outreachStatus === "completed" ||
        event.outreachStatus === "needs_human"
      ) {
        terminalStatusCount += 1;
        continue;
      }

      const existingJob = await ctx.db
        .query("callJobs")
        .withIndex("by_maintenance_event_id", (q) =>
          q.eq("maintenanceEventId", event._id),
        )
        .first();

      if (existingJob) {
        alreadyQueuedCount += 1;
        continue;
      }

      await ctx.db.insert("callJobs", {
        organizationId: orgId,
        botId: bot._id,
        workflowId,
        maintenanceEventId: event._id,
        customerId: event.customerId,
        status: "pending",
        scheduledFor: now,
        attemptCount: 0,
        maxAttempts: workflow.maxAttempts,
        createdAt: now,
        updatedAt: now,
      });

      await ctx.db.patch(event._id, {
        outreachStatus: "queued",
        updatedAt: now,
      });

      queuedCount += 1;
    }

    return {
      checkedCount: events.length,
      queuedCount,
      skippedCount:
        alreadyQueuedCount +
        alreadyBookedCount +
        doNotCallCount +
        terminalStatusCount,
      alreadyQueuedCount,
      alreadyBookedCount,
      doNotCallCount,
      terminalStatusCount,
    };
  },
});

export const queueMaintenanceEventForTest = mutation({
  args: {
    maintenanceEventId: v.id("maintenanceEvents"),
  },
  handler: async (ctx, args) => {
    const { orgId, bot } = await requireCurrentBot(ctx);
    const workflowId = await ensureDefaultWorkflowRecord(ctx, { orgId, bot });
    const workflow = await ctx.db.get(workflowId);
    const event = await ctx.db.get(args.maintenanceEventId);

    if (!workflow || !event || event.botId !== bot._id) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Maintenance event not found.",
      });
    }

    if (!workflow.manualEnabled) {
      throw new ConvexError({
        code: "FAILED_PRECONDITION",
        message: "Manual runs are disabled for this workflow.",
      });
    }

    const existingJobs = await ctx.db
      .query("callJobs")
      .withIndex("by_maintenance_event_id", (q) =>
        q.eq("maintenanceEventId", event._id),
      )
      .collect();
    const activeJob = existingJobs.find((job) =>
      job.status === "dialing" || job.status === "in_progress",
    );

    const now = Date.now();
    const job = activeJob ?? existingJobs[0];

    if (job) {
      const activeAttempts = await ctx.db
        .query("callAttempts")
        .withIndex("by_call_job_id", (q) => q.eq("callJobId", job._id))
        .collect();

      for (const attempt of activeAttempts) {
        if (attempt.status !== "dialing" && attempt.status !== "in_progress") {
          continue;
        }

        await ctx.db.patch(attempt._id, {
          status: "failed",
          endedAt: now,
          outcome: "Reset locally for another test call.",
          updatedAt: now,
        });
      }

      await ctx.db.patch(job._id, {
        status: "pending",
        scheduledFor: now,
        attemptCount: 0,
        maxAttempts: workflow.maxAttempts,
        nextAttemptAt: undefined,
        providerCallId: undefined,
        outcome: undefined,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("callJobs", {
        organizationId: orgId,
        botId: bot._id,
        workflowId,
        maintenanceEventId: event._id,
        customerId: event.customerId,
        status: "pending",
        scheduledFor: now,
        attemptCount: 0,
        maxAttempts: workflow.maxAttempts,
        createdAt: now,
        updatedAt: now,
      });
    }

    await ctx.db.patch(event._id, {
      appointmentStatus: "not_booked",
      outreachStatus: "queued",
      doNotCall: false,
      bookedAt: undefined,
      externalAppointmentId: undefined,
      updatedAt: now,
    });

    return { queued: true };
  },
});

export const deleteMaintenanceEventForTest = mutation({
  args: {
    maintenanceEventId: v.id("maintenanceEvents"),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireCurrentBot(ctx);
    const event = await ctx.db.get(args.maintenanceEventId);

    if (!event || event.botId !== bot._id) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Maintenance event not found.",
      });
    }

    const jobs = await ctx.db
      .query("callJobs")
      .withIndex("by_maintenance_event_id", (q) =>
        q.eq("maintenanceEventId", event._id),
      )
      .collect();

    for (const job of jobs) {
      const attempts = await ctx.db
        .query("callAttempts")
        .withIndex("by_call_job_id", (q) => q.eq("callJobId", job._id))
        .collect();

      for (const attempt of attempts) {
        if (attempt.providerCallId) {
          const callEvents = await ctx.db
            .query("callEvents")
            .withIndex("by_provider_call_id", (q) =>
              q.eq("providerCallId", attempt.providerCallId),
            )
            .collect();
          for (const callEvent of callEvents) {
            await ctx.db.delete(callEvent._id);
          }
        }

        await ctx.db.delete(attempt._id);
      }

      await ctx.db.delete(job._id);
    }

    const appointments = await ctx.db
      .query("outreachAppointments")
      .withIndex("by_maintenance_event_id", (q) =>
        q.eq("maintenanceEventId", event._id),
      )
      .collect();
    for (const appointment of appointments) {
      await ctx.db.delete(appointment._id);
    }

    await ctx.db.delete(event._id);

    const remainingCustomerEvents = await ctx.db
      .query("maintenanceEvents")
      .withIndex("by_customer_id", (q) => q.eq("customerId", event.customerId))
      .collect();

    if (remainingCustomerEvents.length === 0) {
      const vehicles = await ctx.db
        .query("customerVehicles")
        .withIndex("by_customer_id", (q) => q.eq("customerId", event.customerId))
        .collect();
      for (const vehicle of vehicles) {
        await ctx.db.delete(vehicle._id);
      }
      await ctx.db.delete(event.customerId);
    }

    return { deleted: true };
  },
});

export const getQueueSummary = query({
  args: {},
  handler: async (ctx) => {
    const { bot } = await requireCurrentBot(ctx);
    const workflow = await ctx.db
      .query("outreachWorkflows")
      .withIndex("by_bot_id_and_type", (q) =>
        q.eq("botId", bot._id).eq("type", "maintenance_appointment_outreach"),
      )
      .unique();

    const eventCounts = {
      imported: 0,
      notQueued: 0,
      queued: 0,
      completed: 0,
      doNotCall: 0,
      needsHuman: 0,
      booked: 0,
    };

    const events = await ctx.db
      .query("maintenanceEvents")
      .withIndex("by_bot_id", (q) => q.eq("botId", bot._id))
      .collect();

    for (const event of events) {
      eventCounts.imported += 1;
      if (event.outreachStatus === "not_queued") eventCounts.notQueued += 1;
      if (event.outreachStatus === "queued") eventCounts.queued += 1;
      if (event.outreachStatus === "completed") eventCounts.completed += 1;
      if (event.outreachStatus === "do_not_call") eventCounts.doNotCall += 1;
      if (event.outreachStatus === "needs_human") eventCounts.needsHuman += 1;
      if (event.appointmentStatus === "booked") eventCounts.booked += 1;
    }

    const jobCounts = emptyJobCounts();

    if (workflow) {
      const jobs = await ctx.db
        .query("callJobs")
        .withIndex("by_workflow_id", (q) => q.eq("workflowId", workflow._id))
        .collect();

      for (const job of jobs) {
        incrementJobCount(jobCounts, job.status);
      }
    }

    return {
      workflowId: workflow?._id ?? null,
      eventCounts,
      jobCounts,
    };
  },
});

export const listCallJobs = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireCurrentBot(ctx);
    const workflow = await ctx.db
      .query("outreachWorkflows")
      .withIndex("by_bot_id_and_type", (q) =>
        q.eq("botId", bot._id).eq("type", "maintenance_appointment_outreach"),
      )
      .unique();

    if (!workflow) {
      return [];
    }

    const limit = Math.min(Math.max(args.limit ?? 25, 1), 100);
    const jobs = await ctx.db
      .query("callJobs")
      .withIndex("by_workflow_id", (q) => q.eq("workflowId", workflow._id))
      .order("desc")
      .take(limit);

    return await Promise.all(
      jobs.map(async (job) => {
        const [customer, maintenanceEvent] = await Promise.all([
          ctx.db.get(job.customerId),
          ctx.db.get(job.maintenanceEventId),
        ]);
        const vehicle = maintenanceEvent
          ? await ctx.db.get(maintenanceEvent.vehicleId)
          : null;

        return {
          ...job,
          customer,
          maintenanceEvent,
          vehicle,
        };
      }),
    );
  },
});

export const dispatchPendingCalls = action({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<DispatchPendingCallsResult> => {
    const { identity, orgId, userId } = await requireIdentity(ctx);
    const bot: Doc<"bots"> | null = await ctx.runQuery(internal.system.bots.getCurrentByUser, {
      organizationId: orgId,
      userId,
      includeAllForOrgAdmin: isOrganizationAdmin(identity),
    });

    if (!bot) {
      throw new ConvexError({
        code: "FAILED_PRECONDITION",
        message: "No bot selected.",
      });
    }

    const requestedLimit = Math.min(Math.max(args.limit ?? 1, 1), 10);
    return (await ctx.runAction(
      internal.system.outreach.dispatchPendingCallsForBot,
      {
        botId: bot._id,
        requestedLimit,
      },
    )) as DispatchPendingCallsResult;
  },
});

export const listMaintenanceEvents = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireCurrentBot(ctx);
    const limit = Math.min(Math.max(args.limit ?? 25, 1), 100);
    const events = await ctx.db
      .query("maintenanceEvents")
      .withIndex("by_bot_id_and_created_at", (q) => q.eq("botId", bot._id))
      .order("desc")
      .take(limit);

    return await Promise.all(
      events.map(async (event) => {
        const [customer, vehicle] = await Promise.all([
          ctx.db.get(event.customerId),
          ctx.db.get(event.vehicleId),
        ]);
        const callJobs = await ctx.db
          .query("callJobs")
          .withIndex("by_maintenance_event_id", (q) =>
            q.eq("maintenanceEventId", event._id),
          )
          .collect();
        const latestCallJob = callJobs.sort(
          (a, b) => b.updatedAt - a.updatedAt,
        )[0] ?? null;

        return {
          ...event,
          customer,
          vehicle,
          latestCallJob,
        };
      }),
    );
  },
});

export const listImportBatches = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireCurrentBot(ctx);
    const limit = Math.min(Math.max(args.limit ?? 10, 1), 50);

    return await ctx.db
      .query("outreachImportBatches")
      .withIndex("by_bot_id_and_created_at", (q) => q.eq("botId", bot._id))
      .order("desc")
      .take(limit);
  },
});
