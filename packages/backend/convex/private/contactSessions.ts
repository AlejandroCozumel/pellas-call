import { ConvexError, v } from "convex/values";
import { query } from "../_generated/server";
import { requireCurrentBot } from "../lib/botContext";

export const getOneByConversationId = query({
  args: {
    conversationId: v.id("conversations"),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireCurrentBot(ctx);

    const conversation = await ctx.db.get(args.conversationId);

    if (!conversation) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Conversation not found.",
      });
    }

    if (conversation.botId !== bot._id) {
      throw new ConvexError({
        code: "UNAUTHORIZED",
        message: "Invalid bot.",
      });
    }

    const contactSession = await ctx.db.get(conversation.contactSessionId);

    return contactSession;
  },
});
