import { action } from "../_generated/server";
import { v } from "convex/values";
import { getVapiEnvCredentials } from "../lib/secrets";

export const getVapiSecrets = action({
  args: {
    botId: v.id("bots"),
  },
  handler: async (ctx, args) => {
    void ctx;
    void args;
    const credentials = getVapiEnvCredentials();
    if (!credentials) return null;

    return {
      publicApiKey: credentials.publicApiKey,
    };
  },
});
