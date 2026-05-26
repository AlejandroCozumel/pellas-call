import { ConvexError, v } from "convex/values";
import { action } from "../_generated/server";
import { internal } from "../_generated/api";
import { isOrganizationAdmin, requireIdentity } from "../lib/botContext";

export const upsert = action({
  args: {
    service: v.union(v.literal("vapi"), v.literal("google_calendar")),
    value: v.string(),
  },
  handler: async (ctx, args) => {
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

    await ctx.runAction(internal.system.secrets.upsert, {
      service: args.service,
      organizationId: orgId,
      botId: bot._id,
      value: args.value,
    });
  },
});
