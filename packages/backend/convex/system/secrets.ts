import { v } from "convex/values";
import { internalAction } from "../_generated/server";
import { upsertSecret } from "../lib/secrets";
import { internal } from "../_generated/api";

export const upsert = internalAction({
  args: {
    organizationId: v.string(),
    botId: v.id("bots"),
    service: v.union(v.literal("vapi"), v.literal("google_calendar")),
    value: v.any(),
  },
  handler: async (ctx, args) => {
    const secretName = `tenant/${args.organizationId}/bots/${args.botId}/${args.service}`;
    const parsedValue =
      typeof args.value === "string" ? JSON.parse(args.value) : args.value;
    await upsertSecret(secretName, parsedValue);

    await ctx.runMutation(internal.system.plugins.upsert, {
      service: args.service,
      secretName,
      organizationId: args.organizationId,
      botId: args.botId,
    }
    )

    return { success: true };
  },
});
