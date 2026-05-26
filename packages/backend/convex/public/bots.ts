import { v } from "convex/values";
import { query } from "../_generated/server";

export const validate = query({
  args: {
    botId: v.id("bots"),
  },
  handler: async (ctx, args) => {
    const bot = await ctx.db.get(args.botId);

    if (!bot || bot.isArchived) {
      return { valid: false, reason: "Bot not found" };
    }

    return { valid: true, bot };
  },
});
