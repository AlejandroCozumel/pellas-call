import { ConvexError, v } from "convex/values";
import { action } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";

type Slot = {
  start: string;
  end: string;
  label: string;
};

const validateWebhookSecret = (secret?: string) => {
  const configuredSecret = process.env.OUTREACH_BOOKING_SECRET;
  const requiresSecret =
    process.env.NODE_ENV === "production" ||
    process.env.REQUIRE_OUTREACH_SECRETS === "true";
  if (requiresSecret && !configuredSecret) {
    if (secret) return;
    throw new ConvexError({
      code: "FAILED_PRECONDITION",
      message: "OUTREACH_BOOKING_SECRET is required.",
    });
  }
  if (configuredSecret && secret !== configuredSecret) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Invalid outreach booking secret.",
    });
  }
};

const resolveCallJobId = async (
  ctx: ActionCtx,
  args: {
    callJobId?: Id<"callJobs">;
    providerCallId?: string;
  },
) => {
  if (args.callJobId) return args.callJobId;

  if (args.providerCallId) {
    const callJobId = (await ctx.runQuery(
      internal.system.outreach.getCallJobIdByProviderCallId,
      { providerCallId: args.providerCallId },
    )) as Id<"callJobs"> | null;

    if (callJobId) return callJobId;
  }

  throw new ConvexError({
    code: "BAD_REQUEST",
    message: "callJobId or providerCallId is required.",
  });
};

export const getSlots = action({
  args: {
    callJobId: v.optional(v.id("callJobs")),
    providerCallId: v.optional(v.string()),
    secret: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ slots: Slot[] }> => {
    validateWebhookSecret(args.secret);
    const callJobId = await resolveCallJobId(ctx, args);
    const slots = (await ctx.runAction(
      internal.system.outreach.getAvailableSlotsForCallJob,
      { callJobId },
    )) as Slot[];

    return { slots };
  },
});

export const bookSlot = action({
  args: {
    callJobId: v.optional(v.id("callJobs")),
    providerCallId: v.optional(v.string()),
    slotStartIso: v.string(),
    slotEndIso: v.string(),
    workshopId: v.optional(v.string()),
    secret: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    appointmentId: Id<"outreachAppointments">;
    externalAppointmentId: string | null;
    status: "confirmed";
    appointmentLabel: string;
  }> => {
    validateWebhookSecret(args.secret);
    const callJobId = await resolveCallJobId(ctx, args);
    return (await ctx.runAction(
      internal.system.outreach.bookAppointmentForCallJob,
      {
        callJobId,
        slotStartIso: args.slotStartIso,
        slotEndIso: args.slotEndIso,
        workshopId: args.workshopId,
      },
    )) as {
      appointmentId: Id<"outreachAppointments">;
      externalAppointmentId: string | null;
      status: "confirmed";
      appointmentLabel: string;
    };
  },
});
