import { ConvexError, v } from "convex/values";
import { components, internal } from "../_generated/api";
import { internalAction, internalMutation, internalQuery } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { getVapiEnvCredentials } from "../lib/secrets";
import { Vapi, VapiClient } from "@vapi-ai/server-sdk";
import { saveMessage } from "@convex-dev/agent";
import { SupportAgent } from "./ai/agents/supportAgent";

const activeCallStatuses = new Set(["dialing", "in_progress"]);
const dayMs = 24 * 60 * 60 * 1000;
const spanishLocale = "es-NI";

type FinalCallStatus = "completed" | "no_answer" | "failed" | "rejected";

const rejectedEndedReasons = new Set([
  "customer-busy",
  "customer-ended-call",
  "customer-ended-call-before-warm-transfer",
  "customer-ended-call-after-warm-transfer-attempt",
  "vonage-rejected",
  "declined",
  "rejected",
  "busy",
  "cancelled",
  "canceled",
]);

const noAnswerEndedReasons = new Set([
  "customer-did-not-answer",
  "no-answer",
  "no_answer",
  "no-answered",
  "voicemail",
  "silence-timed-out",
  "assistant-join-timed-out",
  "phone-call-provider-bypass-enabled-but-no-call-received",
  "call.in-progress.error-assistant-did-not-receive-customer-audio",
]);

const failureEndedReasons = new Set([
  "assistant-request-failed",
  "assistant-request-returned-error",
  "assistant-request-returned-unspeakable-error",
  "assistant-request-returned-invalid-assistant",
  "assistant-request-returned-no-assistant",
  "assistant-request-returned-forwarding-phone-number",
  "assistant-not-valid",
  "assistant-not-found",
  "twilio-failed-to-connect-call",
  "twilio-reported-customer-misdialed",
  "vonage-failed-to-connect-call",
  "call.in-progress.error-transfer-failed",
  "call.in-progress.error-sip-inbound-call-failed-to-connect",
  "call.in-progress.error-sip-outbound-call-failed-to-connect",
]);

const failureEndedReasonPrefixes = [
  "call-start-error-",
  "call.start.error-",
  "pipeline-error-",
  "call.in-progress.error-",
];

const spanishAssistantOverrides = {
  transcriber: {
    provider: "azure",
    language: "es-NI",
  },
  firstMessage:
    "Hola, le habla el asistente virtual del taller. Le llamo para ayudarle a agendar su próximo mantenimiento. ¿Tiene un momento para conversar?",
} satisfies Pick<Vapi.AssistantOverrides, "transcriber" | "firstMessage">;

type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

type Slot = {
  start: string;
  end: string;
  label: string;
};

type DispatchPendingCallsForBotResult = {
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

type AppointmentReservation = {
  appointmentId: Id<"outreachAppointments">;
  workflowId: Id<"outreachWorkflows">;
  botId: Id<"bots">;
  calendarId: string | null;
  timezone: string;
  scheduledStartTime: number;
  scheduledEndTime: number;
  customerId: Id<"workshopCustomers">;
  maintenanceEventId: Id<"maintenanceEvents">;
};

type BookAppointmentResult = {
  appointmentId: Id<"outreachAppointments">;
  externalAppointmentId: string | null;
  status: "confirmed";
  appointmentLabel: string;
};

type DueWorkflowRun = {
  runId: Id<"outreachAutomationRuns">;
  botId: Id<"bots">;
  workflowId: Id<"outreachWorkflows">;
  requestedDispatchLimit: number;
};

type DueWorkflowResult = {
  runs: DueWorkflowRun[];
};

type DispatchTarget = {
  botId: Id<"bots">;
  workflowId: Id<"outreachWorkflows">;
  requestedDispatchLimit: number;
};

type DispatchConfig = {
  assistantId: string | null;
  phoneNumberId: string | null;
  requiredPhoneNumberProvider: "twilio" | "any";
};

type PendingDispatchTickResult = {
  targets: number;
  startedCount: number;
  failedCount: number;
};

const getMessage = (payload: unknown): Record<string, unknown> => {
  if (typeof payload !== "object" || payload === null) return {};
  const record = payload as Record<string, unknown>;
  const message = record.message;
  return typeof message === "object" && message !== null
    ? (message as Record<string, unknown>)
    : record;
};

const getRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;

const getString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value : undefined;

const getArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const getTimestamp = (value: unknown): number | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
};

const normalizeProviderValue = (value?: string) =>
  value?.toLowerCase().trim().replace(/_/g, "-");

const classifyFinalStatus = (endedReason?: string): FinalCallStatus => {
  const normalized = normalizeProviderValue(endedReason);

  if (!normalized) {
    return "completed";
  }
  if (rejectedEndedReasons.has(normalized)) {
    return "rejected";
  }
  if (noAnswerEndedReasons.has(normalized)) {
    return "no_answer";
  }
  if (
    failureEndedReasons.has(normalized) ||
    failureEndedReasonPrefixes.some((prefix) => normalized.startsWith(prefix))
  ) {
    return "failed";
  }
  return "completed";
};

const statusUpdateToFinalStatus = (
  status?: string,
  endedReason?: string,
): FinalCallStatus | null => {
  const normalizedStatus = normalizeProviderValue(status) ?? "";

  if (!normalizedStatus) return null;
  if (normalizedStatus === "ended" || normalizedStatus === "completed") {
    return classifyFinalStatus(endedReason);
  }
  if (
    normalizedStatus === "rejected" ||
    normalizedStatus === "declined" ||
    normalizedStatus === "cancelled" ||
    normalizedStatus === "canceled" ||
    normalizedStatus === "busy"
  ) {
    return "rejected";
  }
  if (
    normalizedStatus === "no-answer" ||
    normalizedStatus === "voicemail"
  ) {
    return "no_answer";
  }
  if (normalizedStatus === "failed" || normalizedStatus === "error") {
    return "failed";
  }

  return null;
};

const normalizePhone = (value?: string) => value?.replace(/[^\d+]/g, "") || undefined;

const getVapiPhoneNumberProvider = (
  phoneNumber: Vapi.ListPhoneNumbersResponseItem,
) => {
  const provider = (phoneNumber as { provider?: string }).provider;
  return provider ?? "unknown";
};

const getSpeakerRole = (speaker: string): "user" | "assistant" | null => {
  const normalized = speaker.toLowerCase().trim();
  if (["user", "customer", "client", "caller", "human"].includes(normalized)) {
    return "user";
  }
  if (["assistant", "ai", "agent", "bot"].includes(normalized)) {
    return "assistant";
  }
  return null;
};

const transcriptToTurns = (transcript?: string) => {
  if (!transcript) return [];
  const turns: Array<{ role: "user" | "assistant"; content: string }> = [];

  for (const line of transcript.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const match = trimmed.match(/^([A-Za-z ]{1,24}):\s*(.+)$/);
    if (!match) continue;

    const role = getSpeakerRole(match[1] ?? "");
    const content = match[2]?.trim();
    if (!role || !content) continue;
    turns.push({ role, content });
  }

  return turns;
};

const messageArrayToTurns = (message: Record<string, unknown>) => {
  const candidates = [
    ...getArray(message.messages),
    ...getArray(message.conversation),
    ...getArray(message.artifactMessages),
  ];
  const turns: Array<{ role: "user" | "assistant"; content: string }> = [];

  for (const item of candidates) {
    const record = getRecord(item);
    if (!record) continue;
    const rawRole =
      getString(record.role) ??
      getString(record.speaker) ??
      getString(record.type);
    const role = rawRole ? getSpeakerRole(rawRole) : null;
    const content =
      getString(record.message) ??
      getString(record.content) ??
      getString(record.text) ??
      getString(record.transcript);
    if (!role || !content) continue;
    turns.push({ role, content });
  }

  return turns;
};

const normalizeTurnContent = (content: string) =>
  content.toLowerCase().replace(/\s+/g, " ").trim();

const dedupeTurns = (
  turns: Array<{ role: "user" | "assistant"; content: string }>,
) => {
  const seen = new Set<string>();
  const deduped: Array<{ role: "user" | "assistant"; content: string }> = [];

  for (const turn of turns) {
    const key = `${turn.role}:${normalizeTurnContent(turn.content)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(turn);
  }

  return deduped;
};

const parseTime = (value: string) => {
  const [hourText, minuteText] = value.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return { hour, minute };
};

const getSpanishDayPeriod = (hour: number) => {
  if (hour < 12) return "de la mañana";
  if (hour < 19) return "de la tarde";
  return "de la noche";
};

const formatSpanishDateTime = (timestamp: number, timezone: string) => {
  const parts = new Intl.DateTimeFormat(spanishLocale, {
    timeZone: timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = Number(get("hour"));
  const hour12 = hour % 12 || 12;
  return `${get("weekday")} ${get("day")} de ${get("month")}, ${hour12}:${get("minute")} ${getSpanishDayPeriod(hour)}`;
};

const formatSpanishYear = (year: number) => {
  if (year < 2000 || year > 2099) return String(year);

  const units = [
    "",
    "uno",
    "dos",
    "tres",
    "cuatro",
    "cinco",
    "seis",
    "siete",
    "ocho",
    "nueve",
  ];
  const teens: Record<number, string> = {
    10: "diez",
    11: "once",
    12: "doce",
    13: "trece",
    14: "catorce",
    15: "quince",
    16: "dieciséis",
    17: "diecisiete",
    18: "dieciocho",
    19: "diecinueve",
  };
  const tens: Record<number, string> = {
    20: "veinte",
    30: "treinta",
    40: "cuarenta",
    50: "cincuenta",
    60: "sesenta",
    70: "setenta",
    80: "ochenta",
    90: "noventa",
  };
  const lastTwo = year - 2000;

  if (lastTwo === 0) return "dos mil";
  if (lastTwo < 10) return `dos mil ${units[lastTwo]}`;
  if (lastTwo < 20) return `dos mil ${teens[lastTwo]}`;
  if (lastTwo < 30) {
    const twenties: Record<number, string> = {
      21: "veintiuno",
      22: "veintidós",
      23: "veintitrés",
      24: "veinticuatro",
      25: "veinticinco",
      26: "veintiséis",
      27: "veintisiete",
      28: "veintiocho",
      29: "veintinueve",
    };
    return lastTwo === 20 ? "dos mil veinte" : `dos mil ${twenties[lastTwo]}`;
  }

  const ten = Math.floor(lastTwo / 10) * 10;
  const unit = lastTwo % 10;
  return unit === 0
    ? `dos mil ${tens[ten]}`
    : `dos mil ${tens[ten]} y ${units[unit]}`;
};

const formatSpanishDate = (timestamp: number, timezone: string) => {
  const parts = new Intl.DateTimeFormat(spanishLocale, {
    timeZone: timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatToParts(new Date(timestamp));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("weekday")} ${get("day")} de ${get("month")} de ${formatSpanishYear(Number(get("year")))}`;
};

const getLocalParts = (timestamp: number, timezone: string) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekdayMap: Record<string, Weekday> = {
    Mon: "mon",
    Tue: "tue",
    Wed: "wed",
    Thu: "thu",
    Fri: "fri",
    Sat: "sat",
    Sun: "sun",
  };
  return {
    weekday: weekdayMap[get("weekday")] ?? "mon",
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    dateKey: [get("year"), get("month"), get("day")].join("-"),
  };
};

const getTimezoneOffsetMs = (timestamp: number, timezone: string) => {
  const local = getLocalParts(timestamp, timezone);
  return Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    0,
    0,
  ) - timestamp;
};

const zonedDateTimeToUtcMs = (args: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  timezone: string;
}) => {
  const utcGuess = Date.UTC(
    args.year,
    args.month - 1,
    args.day,
    args.hour,
    args.minute,
    0,
    0,
  );
  let utcTime = utcGuess - getTimezoneOffsetMs(utcGuess, args.timezone);
  utcTime = utcGuess - getTimezoneOffsetMs(utcTime, args.timezone);
  return utcTime;
};

const shouldRunWorkflowToday = (
  workflow: Doc<"outreachWorkflows">,
  now: number,
) => {
  if (workflow.status !== "enabled" || !workflow.cronEnabled) return false;
  const local = getLocalParts(now, workflow.timezone);
  if (!workflow.enabledWeekdays.includes(local.weekday)) return false;
  const runTime = parseTime(workflow.dailyRunTime);
  if (!runTime) return false;
  return local.hour > runTime.hour || (local.hour === runTime.hour && local.minute >= runTime.minute);
};

const queueEligibleEventsForWorkflow = async (
  ctx: MutationCtx,
  workflow: Doc<"outreachWorkflows">,
) => {
  const now = Date.now();
  const threshold = now + workflow.daysBeforeDue * dayMs;
  const events = await ctx.db
    .query("maintenanceEvents")
    .withIndex("by_bot_id_and_due_date", (q) =>
      q.eq("botId", workflow.botId).lte("dueDate", threshold),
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

    if (event.outreachStatus === "completed" || event.outreachStatus === "needs_human") {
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
      organizationId: workflow.organizationId,
      botId: workflow.botId,
      workflowId: workflow._id,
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

  const skippedCount =
    alreadyQueuedCount + alreadyBookedCount + doNotCallCount + terminalStatusCount;

  return {
    checkedCount: events.length,
    queuedCount,
    skippedCount,
  };
};

const overlaps = (
  start: number,
  end: number,
  busyStart: number,
  busyEnd: number,
) => start < busyEnd && end > busyStart;

const buildCandidateSlots = (
  workflow: Doc<"outreachWorkflows">,
  existingAppointments: Array<Doc<"outreachAppointments">>,
  googleBusySlots: Array<{ start: number; end: number }>,
): Slot[] => {
  const durationMinutes = workflow.appointmentDurationMinutes ?? 60;
  const startTime = parseTime(workflow.allowedCallStart) ?? { hour: 8, minute: 30 };
  const endTime = parseTime(workflow.allowedCallEnd) ?? { hour: 17, minute: 0 };
  const now = Date.now();
  const slots: Slot[] = [];
  const existingBusy = existingAppointments
    .filter((appointment) => appointment.status !== "canceled")
    .map((appointment) => ({
      start: appointment.scheduledStartTime,
      end: appointment.scheduledEndTime,
    }));

  for (let dayOffset = 1; dayOffset <= workflow.slotLookaheadDays; dayOffset++) {
    if (slots.length >= workflow.slotsToOffer) break;
    const dayStart = new Date(now + dayOffset * dayMs);
    dayStart.setUTCHours(startTime.hour, startTime.minute, 0, 0);
    const dayEnd = new Date(now + dayOffset * dayMs);
    dayEnd.setUTCHours(endTime.hour, endTime.minute, 0, 0);
    const local = getLocalParts(dayStart.getTime(), workflow.timezone);
    if (!workflow.enabledWeekdays.includes(local.weekday)) continue;

    for (
      let slotStart = dayStart.getTime();
      slotStart + durationMinutes * 60_000 <= dayEnd.getTime();
      slotStart += durationMinutes * 60_000
    ) {
      const slotEnd = slotStart + durationMinutes * 60_000;
      const isBusy = [...existingBusy, ...googleBusySlots].some((busy) =>
        overlaps(slotStart, slotEnd, busy.start, busy.end),
      );
      if (isBusy) continue;
      slots.push({
        start: new Date(slotStart).toISOString(),
        end: new Date(slotEnd).toISOString(),
        label: formatSpanishDateTime(slotStart, workflow.timezone),
      });
      if (slots.length >= workflow.slotsToOffer) break;
    }
  }

  return slots;
};

const buildMockCandidateSlots = (workflow: Doc<"outreachWorkflows">): Slot[] => {
  const durationMinutes = workflow.appointmentDurationMinutes ?? 60;
  const now = Date.now();
  const slots: Slot[] = [];
  const startMinutes = 9 * 60;
  const endMinutes = 17 * 60;

  for (let dayOffset = 1; dayOffset <= workflow.slotLookaheadDays; dayOffset++) {
    if (slots.length >= workflow.slotsToOffer) break;
    const localDay = getLocalParts(now + dayOffset * dayMs, workflow.timezone);
    if (!workflow.enabledWeekdays.includes(localDay.weekday)) continue;

    for (
      let minuteOfDay = startMinutes;
      minuteOfDay + durationMinutes <= endMinutes;
      minuteOfDay += durationMinutes
    ) {
      const slotStart = zonedDateTimeToUtcMs({
        year: localDay.year,
        month: localDay.month,
        day: localDay.day,
        hour: Math.floor(minuteOfDay / 60),
        minute: minuteOfDay % 60,
        timezone: workflow.timezone,
      });
      const slotEnd = slotStart + durationMinutes * 60_000;

      slots.push({
        start: new Date(slotStart).toISOString(),
        end: new Date(slotEnd).toISOString(),
        label: formatSpanishDateTime(slotStart, workflow.timezone),
      });
      if (slots.length >= workflow.slotsToOffer) break;
    }
  }

  return slots;
};

const fetchGoogleBusySlots = async (
  calendarId: string | undefined,
  accessToken: string | undefined,
  timeMin: string,
  timeMax: string,
) => {
  if (!calendarId || !accessToken) return [];

  const response = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      timeMin,
      timeMax,
      items: [{ id: calendarId }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Google Calendar free/busy failed with ${response.status}.`);
  }

  const data = (await response.json()) as {
    calendars?: Record<string, { busy?: Array<{ start: string; end: string }> }>;
  };
  return data.calendars?.[calendarId]?.busy?.map((busy) => ({
    start: Date.parse(busy.start),
    end: Date.parse(busy.end),
  })).filter((busy) => Number.isFinite(busy.start) && Number.isFinite(busy.end)) ?? [];
};

const createGoogleCalendarEvent = async (args: {
  calendarId: string;
  accessToken: string;
  summary: string;
  description: string;
  startIso: string;
  endIso: string;
  timezone: string;
}) => {
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(args.calendarId)}/events`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${args.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        summary: args.summary,
        description: args.description,
        start: { dateTime: args.startIso, timeZone: args.timezone },
        end: { dateTime: args.endIso, timeZone: args.timezone },
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`Google Calendar event creation failed with ${response.status}.`);
  }

  return (await response.json()) as { id?: string; htmlLink?: string };
};

const ensureVoiceConversation = async (
  ctx: MutationCtx,
  args: {
    job: Doc<"callJobs">;
    customer: Doc<"workshopCustomers">;
    providerCallId?: string;
  },
) => {
  const existing = args.providerCallId
    ? await ctx.db
        .query("conversations")
        .withIndex("by_external_thread_id", (q) =>
          q.eq("externalThreadId", args.providerCallId),
        )
        .unique()
    : null;

  if (existing) {
    return existing;
  }

  const now = Date.now();
  const contactSessionId = await ctx.db.insert("contactSessions", {
    name: args.customer.name,
    email: args.customer.email,
    phoneNumber: normalizePhone(args.customer.phone),
    organizationId: args.job.organizationId,
    botId: args.job.botId,
    source: "voice",
    externalContactId: args.customer.phone,
    expiresAt: now + 365 * dayMs,
  });

  const { threadId } = await SupportAgent.createThread(ctx, {
    userId: args.job.botId,
  });

  const conversationId = await ctx.db.insert("conversations", {
    threadId,
    organizationId: args.job.organizationId,
    botId: args.job.botId,
    contactSessionId,
    source: "voice",
    externalContactId: args.customer.phone,
    externalThreadId: args.providerCallId,
    status: "unresolved",
    escalationMarkerSaved: false,
  });

  const conversation = await ctx.db.get(conversationId);
  if (!conversation) {
    throw new Error("Failed to create voice conversation.");
  }

  return conversation;
};

const saveVoiceConversationMessages = async (
  ctx: MutationCtx,
  args: {
    threadId: string;
    summary?: string;
    transcript?: string;
    recordingUrl?: string;
    endedReason?: string;
    turns: Array<{ role: "user" | "assistant"; content: string }>;
  },
) => {
  const intro = [
    args.summary ? `Call summary: ${args.summary}` : null,
    args.endedReason ? `Outcome: ${args.endedReason}` : null,
    args.recordingUrl ? `Recording: ${args.recordingUrl}` : null,
  ].filter(Boolean).join("\n\n");

  if (intro) {
    await saveMessage(ctx, components.agent, {
      threadId: args.threadId,
      message: { role: "assistant", content: intro },
    });
  }

  if (args.turns.length > 0) {
    for (const turn of args.turns.slice(0, 80)) {
      await saveMessage(ctx, components.agent, {
        threadId: args.threadId,
        message: { role: turn.role, content: turn.content },
      });
    }
    return;
  }

  if (args.transcript) {
    await saveMessage(ctx, components.agent, {
      threadId: args.threadId,
      message: { role: "assistant", content: `Transcript:\n${args.transcript}` },
    });
  }
};

type ClaimedDispatchCall = {
  job: Doc<"callJobs">;
  attemptId: Id<"callAttempts">;
  workflow: Doc<"outreachWorkflows">;
  customer: Doc<"workshopCustomers">;
  maintenanceEvent: Doc<"maintenanceEvents">;
  vehicle: Doc<"customerVehicles"> | null;
  assistantId: string;
  phoneNumberId: string;
};

export const getDispatchConfigForBot = internalQuery({
  args: {
    botId: v.id("bots"),
  },
  handler: async (ctx, args): Promise<DispatchConfig | null> => {
    const workflow = await ctx.db
      .query("outreachWorkflows")
      .withIndex("by_bot_id_and_type", (q) =>
        q.eq("botId", args.botId).eq("type", "maintenance_appointment_outreach"),
      )
      .unique();

    if (!workflow) return null;

    return {
      assistantId: workflow.vapiAssistantId ?? null,
      phoneNumberId: workflow.vapiPhoneNumberId ?? null,
      requiredPhoneNumberProvider: workflow.requiredPhoneNumberProvider ?? "twilio",
    };
  },
});

export const claimDispatchBatch = internalMutation({
  args: {
    botId: v.id("bots"),
    requestedLimit: v.number(),
  },
  handler: async (ctx, args) => {
    const workflow = await ctx.db
      .query("outreachWorkflows")
      .withIndex("by_bot_id_and_type", (q) =>
        q.eq("botId", args.botId).eq("type", "maintenance_appointment_outreach"),
      )
      .unique();

    if (!workflow) {
      throw new ConvexError({
        code: "FAILED_PRECONDITION",
        message: "Outreach workflow is not initialized.",
      });
    }

    const assistantId = workflow.vapiAssistantId;
    const phoneNumberId = workflow.vapiPhoneNumberId;

    if (!assistantId || !phoneNumberId) {
      throw new ConvexError({
        code: "FAILED_PRECONDITION",
        message: "Configure Vapi assistant and phone number IDs before dispatching calls.",
      });
    }

    const now = Date.now();
    const jobs = await ctx.db
      .query("callJobs")
      .withIndex("by_workflow_id", (q) => q.eq("workflowId", workflow._id))
      .collect();
    const activeCount = jobs.filter((job) => activeCallStatuses.has(job.status)).length;
    const recentAttempts = await ctx.db
      .query("callAttempts")
      .withIndex("by_bot_id", (q) => q.eq("botId", args.botId))
      .collect();
    const recentStartedCount = recentAttempts.filter(
      (attempt) => attempt.createdAt >= now - 60_000,
    ).length;
    const capacity = Math.min(
      Math.max(workflow.maxConcurrentCalls - activeCount, 0),
      Math.max(workflow.maxCallsPerMinute - recentStartedCount, 0),
      Math.max(Math.floor(args.requestedLimit), 0),
    );

    if (capacity <= 0) {
      return {
        workflow,
        claimed: [],
        skippedReason: "capacity_reached" as const,
      };
    }

    const pendingJobs = await ctx.db
      .query("callJobs")
      .withIndex("by_workflow_id_and_status", (q) =>
        q.eq("workflowId", workflow._id).eq("status", "pending"),
      )
      .take(capacity * 2);

    const claimed: ClaimedDispatchCall[] = [];

    for (const job of pendingJobs) {
      if (claimed.length >= capacity) break;
      if (job.scheduledFor > now) continue;
      if (job.nextAttemptAt && job.nextAttemptAt > now) continue;

      const maintenanceEvent = await ctx.db.get(job.maintenanceEventId);
      const customer = await ctx.db.get(job.customerId);

      if (!maintenanceEvent || !customer) {
        await ctx.db.patch(job._id, {
          status: "failed",
          outcome: "Missing maintenance event or customer.",
          updatedAt: now,
        });
        continue;
      }

      if (
        maintenanceEvent.appointmentStatus === "booked" ||
        maintenanceEvent.doNotCall ||
        maintenanceEvent.outreachStatus === "do_not_call"
      ) {
        await ctx.db.patch(job._id, {
          status: "canceled",
          outcome: "Skipped because maintenance event is no longer callable.",
          updatedAt: now,
        });
        continue;
      }

      const vehicle = await ctx.db.get(maintenanceEvent.vehicleId);
      const attemptNumber = job.attemptCount + 1;
      const attemptId = await ctx.db.insert("callAttempts", {
        organizationId: job.organizationId,
        botId: job.botId,
        workflowId: job.workflowId,
        callJobId: job._id,
        maintenanceEventId: job.maintenanceEventId,
        attemptNumber,
        status: "dialing",
        createdAt: now,
        updatedAt: now,
      });

      await ctx.db.patch(job._id, {
        status: "dialing",
        attemptCount: attemptNumber,
        nextAttemptAt: undefined,
        updatedAt: now,
      });

      claimed.push({
        job: { ...job, status: "dialing" as const, attemptCount: attemptNumber },
        attemptId,
        workflow,
        customer,
        maintenanceEvent,
        vehicle,
        assistantId,
        phoneNumberId,
      });
    }

    return {
      workflow,
      claimed,
      skippedReason: null,
    };
  },
});

export const getSlotContextForCallJob = internalQuery({
  args: {
    callJobId: v.id("callJobs"),
  },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.callJobId);
    if (!job) return null;
    const workflow = await ctx.db.get(job.workflowId);
    const maintenanceEvent = await ctx.db.get(job.maintenanceEventId);
    const customer = await ctx.db.get(job.customerId);
    const appointments = await ctx.db
      .query("outreachAppointments")
      .withIndex("by_workflow_id", (q) => q.eq("workflowId", job.workflowId))
      .collect();
    return {
      job,
      workflow,
      maintenanceEvent,
      customer,
      appointments,
    };
  },
});

export const getCallJobIdByProviderCallId = internalQuery({
  args: {
    providerCallId: v.string(),
  },
  handler: async (ctx, args) => {
    const attempt = await ctx.db
      .query("callAttempts")
      .withIndex("by_provider_call_id", (q) =>
        q.eq("providerCallId", args.providerCallId),
      )
      .first();

    return attempt?.callJobId ?? null;
  },
});

export const getGoogleCalendarSecretNameForBot = internalQuery({
  args: {
    botId: v.id("bots"),
  },
  handler: async (ctx, args) => {
    const plugin = await ctx.db
      .query("plugins")
      .withIndex("by_bot_id_and_service", (q) =>
        q.eq("botId", args.botId).eq("service", "google_calendar"),
      )
      .unique();

    return plugin?.secretName ?? null;
  },
});

export const getAvailableSlotsForCallJob = internalAction({
  args: {
    callJobId: v.id("callJobs"),
  },
  handler: async (ctx, args): Promise<Slot[]> => {
    const context = await ctx.runQuery(
      internal.system.outreach.getSlotContextForCallJob,
      { callJobId: args.callJobId },
    );

    if (!context?.workflow) return [];

    return buildMockCandidateSlots(context.workflow);
  },
});

export const dispatchPendingCallsForBot = internalAction({
  args: {
    botId: v.id("bots"),
    requestedLimit: v.number(),
  },
  handler: async (ctx, args): Promise<DispatchPendingCallsForBotResult> => {
    const credentials = getVapiEnvCredentials();
    if (!credentials) {
      return {
        requestedLimit: args.requestedLimit,
        startedCount: 0,
        failedCount: 0,
        skippedReason: "missing_vapi_private_key",
        results: [],
      };
    }

    const requestedLimit = Math.min(Math.max(Math.floor(args.requestedLimit), 1), 25);
    const dispatchConfig = await ctx.runQuery(
      internal.system.outreach.getDispatchConfigForBot,
      { botId: args.botId },
    );

    if (!dispatchConfig) {
      return {
        requestedLimit,
        startedCount: 0,
        failedCount: 0,
        skippedReason: "missing_outreach_workflow",
        results: [],
      };
    }

    if (!dispatchConfig.assistantId || !dispatchConfig.phoneNumberId) {
      return {
        requestedLimit,
        startedCount: 0,
        failedCount: 0,
        skippedReason: "missing_vapi_call_config",
        results: [],
      };
    }

    const vapiClient = new VapiClient({
      token: credentials.privateApiKey,
    });

    if (dispatchConfig.requiredPhoneNumberProvider === "twilio") {
      let phoneNumbers: Vapi.ListPhoneNumbersResponseItem[];
      try {
        phoneNumbers = await vapiClient.phoneNumbers.list();
      } catch {
        return {
          requestedLimit,
          startedCount: 0,
          failedCount: 0,
          skippedReason: "vapi_phone_number_verification_failed",
          results: [],
        };
      }

      const configuredPhoneNumber = phoneNumbers.find(
        (phoneNumber) => phoneNumber.id === dispatchConfig.phoneNumberId,
      );

      if (!configuredPhoneNumber) {
        return {
          requestedLimit,
          startedCount: 0,
          failedCount: 0,
          skippedReason: "vapi_phone_number_not_found",
          results: [],
        };
      }

      const provider = getVapiPhoneNumberProvider(configuredPhoneNumber);
      if (provider !== "twilio") {
        return {
          requestedLimit,
          startedCount: 0,
          failedCount: 0,
          skippedReason: "vapi_phone_number_must_be_twilio",
          results: [],
        };
      }
    }

    const batch = await ctx.runMutation(internal.system.outreach.claimDispatchBatch, {
      botId: args.botId,
      requestedLimit,
    });

    if (batch.claimed.length === 0) {
      return {
        requestedLimit,
        startedCount: 0,
        failedCount: 0,
        skippedReason: batch.skippedReason,
        results: [],
      };
    }

    const results: DispatchPendingCallsForBotResult["results"] = [];

    for (const item of batch.claimed) {
      const availableSlots = await ctx.runAction(
        internal.system.outreach.getAvailableSlotsForCallJob,
        { callJobId: item.job._id },
      );
      const variableValues = {
        customerName: item.customer.name,
        customerPhone: item.customer.phone,
        vehicle: item.vehicle?.vehicle ?? "",
        plate: item.vehicle?.plate ?? "",
        maintenanceDueDate: formatSpanishDate(
          item.maintenanceEvent.dueDate,
          item.workflow.timezone,
        ),
        maintenanceReason: item.maintenanceEvent.reason,
        preferredWorkshop: item.maintenanceEvent.preferredWorkshop ?? "",
        maintenanceEventId: item.maintenanceEvent._id,
        callJobId: item.job._id,
        availableSlots: JSON.stringify(availableSlots),
      };

      try {
        const response = await vapiClient.calls.create({
          name: `Maintenance outreach - ${item.customer.name}`,
          assistantId: item.assistantId,
          phoneNumberId: item.phoneNumberId,
          customer: {
            number: item.customer.phone,
            name: item.customer.name,
            email: item.customer.email,
            externalId: item.customer.externalCustomerId,
          },
          assistantOverrides: {
            ...spanishAssistantOverrides,
            variableValues,
            serverMessages: [
              "status-update",
              "transcript",
              "conversation-update",
              "end-of-call-report",
            ],
          },
        });

        const providerCallId =
          "id" in response && typeof response.id === "string"
            ? response.id
            : undefined;

        if (!providerCallId) {
          throw new Error("Vapi did not return a provider call ID.");
        }

        await ctx.runMutation(internal.system.outreach.markCallProviderAccepted, {
          callJobId: item.job._id,
          callAttemptId: item.attemptId,
          providerCallId,
        });

        results.push({
          callJobId: item.job._id,
          providerCallId,
          status: "started",
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Failed to start Vapi call.";
        await ctx.runMutation(internal.system.outreach.markCallProviderFailed, {
          callJobId: item.job._id,
          callAttemptId: item.attemptId,
          message,
        });
        results.push({
          callJobId: item.job._id,
          providerCallId: null,
          status: "failed",
          message,
        });
      }
    }

    return {
      requestedLimit,
      startedCount: results.filter((result) => result.status === "started").length,
      failedCount: results.filter((result) => result.status === "failed").length,
      skippedReason: null,
      results,
    };
  },
});

export const markCallProviderAccepted = internalMutation({
  args: {
    callJobId: v.id("callJobs"),
    callAttemptId: v.id("callAttempts"),
    providerCallId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const job = await ctx.db.get(args.callJobId);
    await ctx.db.patch(args.callJobId, {
      providerCallId: args.providerCallId,
      updatedAt: now,
    });
    await ctx.db.patch(args.callAttemptId, {
      providerCallId: args.providerCallId,
      updatedAt: now,
    });

    if (!job) return;

    const customer = await ctx.db.get(job.customerId);
    if (!customer) return;

    const conversation = await ensureVoiceConversation(ctx, {
      job,
      customer,
      providerCallId: args.providerCallId,
    });

    await saveMessage(ctx, components.agent, {
      threadId: conversation.threadId,
      message: {
        role: "assistant",
        content: `Voice call started for ${customer.name}.`,
      },
    });
  },
});

export const markCallProviderFailed = internalMutation({
  args: {
    callJobId: v.id("callJobs"),
    callAttemptId: v.id("callAttempts"),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const job = await ctx.db.get(args.callJobId);
    if (!job) return;

    const workflow = await ctx.db.get(job.workflowId);
    const retryDelayHours = workflow?.retryDelayHours ?? 1;
    const shouldRetry = job.attemptCount < job.maxAttempts;
    await ctx.db.patch(args.callAttemptId, {
      status: "failed",
      endedAt: now,
      outcome: args.message,
      updatedAt: now,
    });
    await ctx.db.patch(args.callJobId, {
      status: shouldRetry ? "pending" : "failed",
      nextAttemptAt: shouldRetry ? now + retryDelayHours * 60 * 60 * 1000 : undefined,
      outcome: args.message,
      updatedAt: now,
    });
  },
});

export const recordVapiWebhookEvent = internalMutation({
  args: {
    payload: v.any(),
    providerCallId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const message = getMessage(args.payload);
    const call = getRecord(message.call);
    const artifact = getRecord(message.artifact) ?? getRecord(call?.artifact);
    const analysis = getRecord(message.analysis) ?? getRecord(call?.analysis);
    const providerCallId =
      getString(call?.id) ??
      args.providerCallId ??
      getString(message.callId) ??
      getString((args.payload as Record<string, unknown>)?.callId);
    const eventType = getString(message.type) ?? "unknown";
    const eventTimestamp = getTimestamp(message.timestamp);
    const providerEventId =
      getString(message.id) ??
      [eventType, providerCallId ?? "unknown", String(eventTimestamp ?? now)].join(":");

    const existingEvent = await ctx.db
      .query("callEvents")
      .withIndex("by_provider_event_id", (q) => q.eq("providerEventId", providerEventId))
      .unique();

    if (existingEvent) {
      return { handled: true, duplicate: true };
    }

    const attempt = providerCallId
      ? await ctx.db
          .query("callAttempts")
          .withIndex("by_provider_call_id", (q) =>
            q.eq("providerCallId", providerCallId),
          )
          .first()
      : null;
    const job = attempt ? await ctx.db.get(attempt.callJobId) : null;

    if (!attempt || !job) {
      return { handled: false, duplicate: false };
    }

    await ctx.db.insert("callEvents", {
      organizationId: job.organizationId,
      botId: job.botId,
      callAttemptId: attempt._id,
      providerEventId,
      providerCallId,
      eventType,
      payload: JSON.stringify(args.payload),
      receivedAt: now,
    });

    const status = getString(message.status);
    const endedReason =
      getString(message.endedReason) ?? getString(call?.endedReason);
    const startedAt =
      getTimestamp(message.startedAt) ??
      getTimestamp(call?.startedAt) ??
      eventTimestamp;
    const endedAt =
      getTimestamp(message.endedAt) ??
      getTimestamp(call?.endedAt) ??
      eventTimestamp ??
      now;
    const transcript =
      getString(message.transcript) ??
      getString(artifact?.transcript);
    const recordingUrl =
      getString(artifact?.recordingUrl) ??
      getString(artifact?.stereoRecordingUrl);
    const summary =
      getString(message.summary) ??
      getString(analysis?.summary);

    if (
      eventType === "conversation-update" ||
      eventType === "transcript" ||
      eventType.startsWith("transcript[")
    ) {
      const customer = await ctx.db.get(job.customerId);
      if (!customer) return { handled: true, duplicate: false };

      const conversation = await ensureVoiceConversation(ctx, {
        job,
        customer,
        providerCallId,
      });

      const turns =
        eventType === "conversation-update"
          ? messageArrayToTurns(message)
          : (() => {
              const role = getSpeakerRole(getString(message.role) ?? "");
              const content =
                getString(message.transcript) ??
                getString(message.originalTranscript);
              const transcriptType = getString(message.transcriptType);
              if (!role || !content || transcriptType === "partial") return [];
              return [{ role, content }];
            })();

      if (turns.length > 0) {
        await ctx.db.patch(attempt._id, {
          status: "in_progress",
          updatedAt: now,
        });
        await ctx.db.patch(job._id, {
          status: "in_progress",
          updatedAt: now,
        });
      }

      if (transcript) {
        const nextTranscript = [attempt.transcript, transcript]
          .filter(Boolean)
          .join("\n");
        await ctx.db.patch(attempt._id, {
          transcript: nextTranscript,
          updatedAt: now,
        });
      }

      return { handled: true, duplicate: false };
    }

    const statusFinalStatus = statusUpdateToFinalStatus(status, endedReason);

    if (eventType === "status-update" && status && !statusFinalStatus) {
      const normalizedStatus = status.toLowerCase().trim();
      const nextStatus =
        normalizedStatus === "in-progress" || normalizedStatus === "in_progress"
          ? "in_progress"
          : "dialing";
      await ctx.db.patch(attempt._id, {
        status: nextStatus,
        startedAt,
        transcript,
        recordingUrl,
        summary,
        updatedAt: now,
      });
      await ctx.db.patch(job._id, {
        status: nextStatus,
        updatedAt: now,
      });
      return { handled: true, duplicate: false };
    }

    if (eventType === "end-of-call-report" || statusFinalStatus) {
      const finalStatus = statusFinalStatus ?? classifyFinalStatus(endedReason);
      const shouldRetry =
        (finalStatus === "no_answer" || finalStatus === "failed") &&
        job.attemptCount < job.maxAttempts;
      const workflow = await ctx.db.get(job.workflowId);
      const retryDelayMs = (workflow?.retryDelayHours ?? 24) * 60 * 60 * 1000;
      const nextJobStatus = job.status === "booked"
        ? "booked"
        : shouldRetry
          ? "pending"
          : finalStatus;

      await ctx.db.patch(attempt._id, {
        status: finalStatus,
        endedAt,
        transcript,
        recordingUrl,
        summary,
        outcome: endedReason ?? finalStatus,
        updatedAt: now,
      });
      await ctx.db.patch(job._id, {
        status: nextJobStatus,
        nextAttemptAt: shouldRetry ? now + retryDelayMs : undefined,
        outcome: endedReason ?? finalStatus,
        updatedAt: now,
      });

      const customer = await ctx.db.get(job.customerId);
      if (customer && eventType === "end-of-call-report") {
        const conversation = await ensureVoiceConversation(ctx, {
          job,
          customer,
          providerCallId,
        });
        const turns = dedupeTurns([
          ...messageArrayToTurns(message),
          ...messageArrayToTurns(artifact ?? {}),
          ...transcriptToTurns(transcript),
        ]);

        if (conversation.status !== "resolved") {
          await saveVoiceConversationMessages(ctx, {
            threadId: conversation.threadId,
            summary,
            transcript,
            recordingUrl,
            endedReason: endedReason ?? finalStatus,
            turns,
          });

          await ctx.db.patch(conversation._id, {
            status: "resolved",
          });
        }
      }

      return { handled: true, duplicate: false };
    }

    return { handled: true, duplicate: false };
  },
});

export const reserveAppointmentLocally = internalMutation({
  args: {
    callJobId: v.id("callJobs"),
    slotStartIso: v.string(),
    slotEndIso: v.string(),
    workshopId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const job = await ctx.db.get(args.callJobId);
    if (!job) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Call job not found.",
      });
    }

    const workflow = await ctx.db.get(job.workflowId);
    const maintenanceEvent = await ctx.db.get(job.maintenanceEventId);
    if (!workflow || !maintenanceEvent) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Workflow or maintenance event not found.",
      });
    }

    const scheduledStartTime = Date.parse(args.slotStartIso);
    const scheduledEndTime = Date.parse(args.slotEndIso);
    if (!Number.isFinite(scheduledStartTime) || !Number.isFinite(scheduledEndTime)) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Invalid appointment slot.",
      });
    }

    const existingAppointments = await ctx.db
      .query("outreachAppointments")
      .withIndex("by_workflow_id", (q) => q.eq("workflowId", workflow._id))
      .collect();
    const hasConflict = existingAppointments.some(
      (appointment) =>
        appointment.status !== "canceled" &&
        overlaps(
          scheduledStartTime,
          scheduledEndTime,
          appointment.scheduledStartTime,
          appointment.scheduledEndTime,
        ),
    );

    if (hasConflict) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "This appointment slot is already reserved.",
      });
    }

    const appointmentId = await ctx.db.insert("outreachAppointments", {
      organizationId: job.organizationId,
      botId: job.botId,
      workflowId: job.workflowId,
      maintenanceEventId: job.maintenanceEventId,
      customerId: job.customerId,
      callJobId: job._id,
      externalCalendarId: workflow.googleCalendarId,
      scheduledStartTime,
      scheduledEndTime,
      workshopId: args.workshopId,
      status: "reserved",
      createdBy: "ai",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.patch(job._id, {
      status: "booked",
      outcome: "Appointment reserved.",
      updatedAt: now,
    });
    await ctx.db.patch(maintenanceEvent._id, {
      appointmentStatus: "booked",
      outreachStatus: "completed",
      bookedAt: now,
      updatedAt: now,
    });

    return {
      appointmentId,
      workflowId: workflow._id,
      botId: workflow.botId,
      calendarId: workflow.googleCalendarId ?? null,
      timezone: workflow.timezone,
      scheduledStartTime,
      scheduledEndTime,
      customerId: job.customerId,
      maintenanceEventId: job.maintenanceEventId,
    };
  },
});

export const confirmAppointment = internalMutation({
  args: {
    appointmentId: v.id("outreachAppointments"),
    externalAppointmentId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const appointment = await ctx.db.get(args.appointmentId);
    if (!appointment) return null;

    await ctx.db.patch(args.appointmentId, {
      status: "confirmed",
      externalAppointmentId: args.externalAppointmentId,
      updatedAt: now,
    });
    await ctx.db.patch(appointment.maintenanceEventId, {
      externalAppointmentId: args.externalAppointmentId,
      updatedAt: now,
    });

    return { success: true };
  },
});

export const bookAppointmentForCallJob = internalAction({
  args: {
    callJobId: v.id("callJobs"),
    slotStartIso: v.string(),
    slotEndIso: v.string(),
    workshopId: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<BookAppointmentResult> => {
    const reservation = (await ctx.runMutation(
      internal.system.outreach.reserveAppointmentLocally,
      args,
    )) as AppointmentReservation;

    await ctx.runMutation(internal.system.outreach.confirmAppointment, {
      appointmentId: reservation.appointmentId,
      externalAppointmentId: undefined,
    });

    return {
      appointmentId: reservation.appointmentId,
      externalAppointmentId: null,
      status: "confirmed" as const,
      appointmentLabel: formatSpanishDateTime(
        reservation.scheduledStartTime,
        reservation.timezone,
      ),
    };
  },
});

export const runEligibilityForDueWorkflows = internalMutation({
  args: {
    now: v.number(),
  },
  handler: async (ctx, args) => {
    const workflows = await ctx.db.query("outreachWorkflows").collect();
    const runs: DueWorkflowRun[] = [];

    for (const workflow of workflows) {
      if (!shouldRunWorkflowToday(workflow, args.now)) continue;

      const localDateKey = getLocalParts(args.now, workflow.timezone).dateKey;
      const existingRun = await ctx.db
        .query("outreachAutomationRuns")
        .withIndex("by_workflow_id_and_date", (q) =>
          q.eq("workflowId", workflow._id).eq("localDateKey", localDateKey),
        )
        .first();

      if (existingRun) continue;

      const runId = await ctx.db.insert("outreachAutomationRuns", {
        organizationId: workflow.organizationId,
        botId: workflow.botId,
        workflowId: workflow._id,
        localDateKey,
        trigger: "cron",
        status: "running",
        checkedCount: 0,
        queuedCount: 0,
        skippedCount: 0,
        startedAt: args.now,
      });

      try {
        const result = await queueEligibleEventsForWorkflow(ctx, workflow);
        await ctx.db.patch(runId, {
          status: "success",
          checkedCount: result.checkedCount,
          queuedCount: result.queuedCount,
          skippedCount: result.skippedCount,
          completedAt: Date.now(),
        });
        runs.push({
          runId,
          botId: workflow.botId,
          workflowId: workflow._id,
          requestedDispatchLimit: workflow.maxCallsPerMinute,
        });
      } catch (error) {
        await ctx.db.patch(runId, {
          status: "failed",
          error: error instanceof Error ? error.message : "Daily outreach run failed.",
          completedAt: Date.now(),
        });
      }
    }

    return { runs };
  },
});

export const updateAutomationRunDispatchCounts = internalMutation({
  args: {
    runId: v.id("outreachAutomationRuns"),
    dispatchStartedCount: v.number(),
    dispatchFailedCount: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.runId, {
      dispatchStartedCount: args.dispatchStartedCount,
      dispatchFailedCount: args.dispatchFailedCount,
    });
  },
});

export const runDailyAutomationTick = internalAction({
  args: {},
  handler: async (ctx): Promise<DueWorkflowResult> => {
    const result = (await ctx.runMutation(
      internal.system.outreach.runEligibilityForDueWorkflows,
      { now: Date.now() },
    )) as DueWorkflowResult;

    for (const run of result.runs) {
      const dispatchResult = await ctx.runAction(
        internal.system.outreach.dispatchPendingCallsForBot,
        {
          botId: run.botId,
          requestedLimit: run.requestedDispatchLimit,
        },
      );
      await ctx.runMutation(
        internal.system.outreach.updateAutomationRunDispatchCounts,
        {
          runId: run.runId,
          dispatchStartedCount: dispatchResult.startedCount,
          dispatchFailedCount: dispatchResult.failedCount,
        },
      );
    }

    return result;
  },
});

export const listPendingDispatchTargets = internalQuery({
  args: {},
  handler: async (ctx): Promise<DispatchTarget[]> => {
    const workflows = await ctx.db.query("outreachWorkflows").collect();
    const targets: DispatchTarget[] = [];

    for (const workflow of workflows) {
      if (workflow.status !== "enabled") continue;

      const pendingJob = await ctx.db
        .query("callJobs")
        .withIndex("by_workflow_id_and_status", (q) =>
          q.eq("workflowId", workflow._id).eq("status", "pending"),
        )
        .first();

      if (!pendingJob) continue;

      targets.push({
        botId: workflow.botId,
        workflowId: workflow._id,
        requestedDispatchLimit: workflow.maxCallsPerMinute,
      });
    }

    return targets;
  },
});

export const runPendingDispatchTick = internalAction({
  args: {},
  handler: async (ctx): Promise<PendingDispatchTickResult> => {
    const targets = (await ctx.runQuery(
      internal.system.outreach.listPendingDispatchTargets,
      {},
    )) as DispatchTarget[];
    let startedCount = 0;
    let failedCount = 0;

    for (const target of targets) {
      const result = await ctx.runAction(
        internal.system.outreach.dispatchPendingCallsForBot,
        {
          botId: target.botId,
          requestedLimit: target.requestedDispatchLimit,
        },
      );
      startedCount += result.startedCount;
      failedCount += result.failedCount;
    }

    return {
      targets: targets.length,
      startedCount,
      failedCount,
    };
  },
});
