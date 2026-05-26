import { mutation, query } from "../_generated/server";
import { ConvexError, v } from "convex/values";
import { requireCurrentBot } from "../lib/botContext";

export const getOne = query({
  args: {},
  handler: async (ctx) => {
    const { bot } = await requireCurrentBot(ctx);

    const appearanceSettings = await ctx.db
      .query("appearanceSettings")
      .withIndex("by_bot_id", (q) => q.eq("botId", bot._id))
      .unique();

    return appearanceSettings;
  },
});

export const upsert = mutation({
  args: {
    avatarStyle: v.string(),
  },
  handler: async (ctx, args) => {
    const { orgId, bot } = await requireCurrentBot(ctx);

    const existing = await ctx.db
      .query("appearanceSettings")
      .withIndex("by_bot_id", (q) => q.eq("botId", bot._id))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        avatarStyle: args.avatarStyle,
      });
    } else {
      await ctx.db.insert("appearanceSettings", {
        organizationId: orgId,
        botId: bot._id,
        avatarStyle: args.avatarStyle,
      });
    }
  },
});
