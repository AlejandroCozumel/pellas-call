import { v } from "convex/values";
import { action } from "../_generated/server";
import { internal } from "../_generated/api";

type VapiWebhookReceiveResult = {
  handled: boolean;
  status: number;
  error?: string;
  duplicate?: boolean;
};

type VapiWebhookRecordResult = {
  handled: boolean;
  duplicate: boolean;
};

const isSecretRequired = () =>
  process.env.NODE_ENV === "production" ||
  process.env.REQUIRE_OUTREACH_SECRETS === "true";

const validateWebhookSecret = (secret?: string) => {
  const configuredSecret = process.env.VAPI_WEBHOOK_SECRET;
  if (configuredSecret && secret !== configuredSecret) {
    return {
      handled: false,
      status: 401,
      error: "Invalid webhook secret.",
    };
  }
  if (isSecretRequired() && !configuredSecret && !secret) {
    return {
      handled: false,
      status: 500,
      error: "VAPI_WEBHOOK_SECRET is required.",
    };
  }
  return null;
};

export const receive = action({
  args: {
    rawBody: v.string(),
    providerCallId: v.optional(v.string()),
    secret: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<VapiWebhookReceiveResult> => {
    const secretError = validateWebhookSecret(args.secret);
    if (secretError) return secretError;

    let payload: unknown;

    try {
      payload = JSON.parse(args.rawBody);
    } catch {
      return {
        handled: false,
        status: 400,
        error: "Invalid JSON body.",
      };
    }

    const result = (await ctx.runMutation(
      internal.system.outreach.recordVapiWebhookEvent,
      { payload, providerCallId: args.providerCallId },
    )) as VapiWebhookRecordResult;

    return {
      ...result,
      status: 200,
    };
  },
});
