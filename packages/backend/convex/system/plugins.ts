import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";

export const upsert = internalMutation({
  args: {
    service: v.union(v.literal("vapi"), v.literal("google_calendar")),
    secretName: v.string(),
    organizationId: v.string(),
    botId: v.id("bots"),
  },
  handler: async (ctx, args) => {
    const existingPlugin = await ctx.db
      .query("plugins")
      .withIndex("by_bot_id_and_service", (q) =>
        q.eq("botId", args.botId).eq("service", args.service),
      )
      .unique();

    if (existingPlugin) {
      await ctx.db.patch(existingPlugin._id, {
        service: args.service,
        secretName: args.secretName,
        botId: args.botId,
      });
    } else {
      await ctx.db.insert("plugins", {
        organizationId: args.organizationId,
        botId: args.botId,
        service: args.service,
        secretName: args.secretName,
      });
    }
  },
});

export const getByBotIdAndService = internalQuery({
  args: {
    botId: v.id("bots"),
    service: v.union(v.literal("vapi"), v.literal("google_calendar")),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("plugins")
      .withIndex("by_bot_id_and_service", (q) =>
        q.eq("botId", args.botId).eq("service", args.service),
      )
      .unique();
  },
});
