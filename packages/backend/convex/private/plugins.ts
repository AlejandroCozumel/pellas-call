import { ConvexError, v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { requireCurrentBot } from "../lib/botContext";

export const remove = mutation({
  args: {
    service: v.union(v.literal("vapi"), v.literal("google_calendar")),
  },
  handler: async (ctx, { service }) => {
    const { bot } = await requireCurrentBot(ctx);

    const existingPlugin = await ctx.db
      .query("plugins")
      .withIndex("by_bot_id_and_service", (q) =>
        q.eq("botId", bot._id).eq("service", service),
      )
      .unique();

    if (!existingPlugin) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Plugin not found.",
      });
    }

    await ctx.db.delete(existingPlugin._id);
  },
});

export const getOne = query({
  args: {
    service: v.union(v.literal("vapi"), v.literal("google_calendar")),
  },
  handler: async (ctx, { service }) => {
    const { bot } = await requireCurrentBot(ctx);

    return await ctx.db
      .query("plugins")
      .withIndex("by_bot_id_and_service", (q) =>
        q.eq("botId", bot._id).eq("service", service),
      )
      .unique();
  },
});
