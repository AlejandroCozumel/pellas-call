import { ConvexError, v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { SupportAgent } from "../system/ai/agents/supportAgent";
import { MessageDoc } from "@convex-dev/agent";
import { paginationOptsValidator, PaginationResult } from "convex/server";
import { Doc } from "../_generated/dataModel";
import { requireCurrentBot } from "../lib/botContext";

export const updateStatus = mutation({
  args: {
    conversationId: v.id("conversations"),
    status: v.union(
      v.literal("unresolved"),
      v.literal("escalated"),
      v.literal("resolved"),
    ),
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

    await ctx.db.patch(args.conversationId, {
      status: args.status,
    });
  },
});

export const getOne = query({
  args: {
    conversationId: v.id("conversations"),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireCurrentBot(ctx);

    const conversation = await ctx.db.get(args.conversationId);

    if (!conversation) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "conversation not found.",
      });
    }

    if (conversation.botId !== bot._id) {
      throw new ConvexError({
        code: "UNAUTHORIZED",
        message: "Invalid bot.",
      });
    }

    const contactSession = await ctx.db.get(conversation.contactSessionId);

    if (!contactSession) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Contact Session not found.",
      });
    }

    return {
      ...conversation,
      contactSession,
    };
  },
});

export const getMany = query({
  args: {
    paginationOpts: paginationOptsValidator,
    status: v.optional(
      v.union(
        v.literal("unresolved"),
        v.literal("escalated"),
        v.literal("resolved"),
      ),
    ),
    source: v.optional(
      v.union(v.literal("widget"), v.literal("whatsapp"), v.literal("voice")),
    ),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireCurrentBot(ctx);

    let conversations: PaginationResult<Doc<"conversations">>;

    if (args.status && args.source) {
      conversations = await ctx.db
        .query("conversations")
        .withIndex("by_status_and_bot_id_and_source", (q) =>
          q
            .eq("status", args.status as Doc<"conversations">["status"])
            .eq("botId", bot._id)
            .eq("source", args.source),
        )
        .order("desc")
        .paginate(args.paginationOpts);
    } else if (args.status) {
      conversations = await ctx.db
        .query("conversations")
        .withIndex("by_status_and_bot_id", (q) =>
          q
            .eq("status", args.status as Doc<"conversations">["status"])
            .eq("botId", bot._id),
        )
        .order("desc")
        .paginate(args.paginationOpts);
    } else if (args.source) {
      conversations = await ctx.db
        .query("conversations")
        .withIndex("by_bot_id_and_source", (q) =>
          q.eq("botId", bot._id).eq("source", args.source),
        )
        .order("desc")
        .paginate(args.paginationOpts);
    } else {
      conversations = await ctx.db
        .query("conversations")
        .withIndex("by_bot_id", (q) => q.eq("botId", bot._id))
        .order("desc")
        .paginate(args.paginationOpts);
    }

    const conversationsWithAditionalData = await Promise.all(
      conversations.page.map(async (conversation) => {
        let lastMessage: MessageDoc | null = null;
        const contactSession = await ctx.db.get(conversation.contactSessionId);

        if (!contactSession) {
          return null;
        }

        const messages = await SupportAgent.listMessages(ctx, {
          threadId: conversation.threadId,
          paginationOpts: { numItems: 1, cursor: null },
        });

        if (messages.page.length > 0) {
          lastMessage = messages.page[0] ?? null;
        }

        return {
          ...conversation,
          lastMessage,
          contactSession,
        };
      }),
    );

    const validConversations = conversationsWithAditionalData.filter(
      (conv): conv is NonNullable<typeof conv> => conv !== null,
    );

    return {
      ...conversations,
      page: validConversations,
    };
  },
});
