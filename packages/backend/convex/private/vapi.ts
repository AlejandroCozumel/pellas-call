import { internal } from "../_generated/api";
import { action } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import { ConvexError } from "convex/values";
import { getVapiEnvCredentials, getVapiEnvStatus } from "../lib/secrets";
import { Vapi, VapiClient } from "@vapi-ai/server-sdk";
import { isOrganizationAdmin, requireIdentity } from "../lib/botContext";

const createVapiClientFromEnv = () => {
  const credentials = getVapiEnvCredentials();
  if (!credentials) {
    throw new ConvexError({
      code: "FAILED_PRECONDITION",
      message: "Vapi backend environment variables are not configured.",
    });
  }
  return new VapiClient({
    token: credentials.privateApiKey,
  });
};

const requireCurrentBot = async (ctx: ActionCtx) => {
  const { identity, orgId, userId } = await requireIdentity(ctx);
  const bot = await ctx.runQuery(internal.system.bots.getCurrentByUser, {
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

  return bot;
};

export const getBackendConfigStatus = action({
  args: {},
  handler: async () => {
    const status = getVapiEnvStatus();
    if (!status.configured) {
      return {
        configured: false,
        valid: false,
        missing: status.missing,
        message: `Missing backend environment variables: ${status.missing.join(", ")}.`,
      };
    }

    const vapiClient = new VapiClient({
      token: status.privateApiKey,
    });

    try {
      await Promise.all([
        vapiClient.assistants.list(),
        vapiClient.phoneNumbers.list(),
      ]);
    } catch {
      return {
        configured: true,
        valid: false,
        missing: [],
        message: "Vapi backend credentials could not be validated.",
      };
    }

    return {
      configured: true,
      valid: true,
      missing: [],
      message: "Vapi backend credentials are configured.",
    };
  },
});

export const getAssistants = action({
  args: {},
  handler: async (ctx) : Promise<Vapi.Assistant[]> => {
    await requireCurrentBot(ctx);
    return await createVapiClientFromEnv().assistants.list();
  },
});

export const getPhoneNumbers = action({
  args: {},
  handler: async (ctx): Promise<Vapi.ListPhoneNumbersResponseItem[]> => {
    await requireCurrentBot(ctx);
    return await createVapiClientFromEnv().phoneNumbers.list();
  },
});
