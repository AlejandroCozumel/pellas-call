import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { listAccessibleBots } from "../lib/botContext";

export const getAccessibleByUser = internalQuery({
  args: {
    organizationId: v.string(),
    userId: v.string(),
    includeAllForOrgAdmin: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    return await listAccessibleBots(ctx, {
      orgId: args.organizationId,
      userId: args.userId,
      includeAllForOrgAdmin: args.includeAllForOrgAdmin,
    });
  },
});

export const getCurrentByUser = internalQuery({
  args: {
    organizationId: v.string(),
    userId: v.string(),
    includeAllForOrgAdmin: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const accessibleBots = await listAccessibleBots(ctx, {
      orgId: args.organizationId,
      userId: args.userId,
      includeAllForOrgAdmin: args.includeAllForOrgAdmin,
    });

    if (accessibleBots.length === 0) {
      return null;
    }

    const selection = await ctx.db
      .query("userSelections")
      .withIndex("by_organization_id_and_user_id", (q) =>
        q.eq("organizationId", args.organizationId).eq("userId", args.userId),
      )
      .unique();

    return (
      accessibleBots.find((bot) => bot._id === selection?.currentBotId) ??
      accessibleBots[0] ??
      null
    );
  },
});
