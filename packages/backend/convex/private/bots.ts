import { ConvexError, v } from "convex/values";
import { mutation, query } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  getCurrentBot,
  isOrganizationAdmin,
  listAccessibleBots,
  requireBotAccess,
  requireIdentity,
  requireOrganizationAdmin,
  setCurrentBotSelection,
  slugifyBotName,
} from "../lib/botContext";

const botRoleValidator = v.union(v.literal("admin"), v.literal("member"));

const compareBotsByName = (a: Doc<"bots">, b: Doc<"bots">) =>
  a.name.localeCompare(b.name);

const ensureBotHasAnotherAdmin = async (
  ctx: Pick<MutationCtx, "db">,
  botId: Doc<"bots">["_id"],
) => {
  const adminMemberships = await ctx.db
    .query("botMemberships")
    .withIndex("by_bot_id", (q) => q.eq("botId", botId))
    .collect()
    .then((memberships) =>
      memberships.filter((membership) => membership.role === "admin"),
    );

  if (adminMemberships.length <= 1) {
    throw new ConvexError({
      code: "FAILED_PRECONDITION",
      message: "Each bot must have at least one admin.",
    });
  }
};

const createUniqueSlug = async (
  ctx: Pick<MutationCtx, "db">,
  organizationId: string,
  name: string,
) => {
  const baseSlug = slugifyBotName(name);
  let nextSlug = baseSlug;
  let attempt = 1;

  while (true) {
    const existing = await ctx.db
      .query("bots")
      .withIndex("by_organization_id_and_slug", (q) =>
        q.eq("organizationId", organizationId).eq("slug", nextSlug),
      )
      .unique();

    if (!existing) {
      return nextSlug;
    }

    attempt += 1;
    nextSlug = `${baseSlug}-${attempt}`;
  }
};

export const getMany = query({
  args: {},
  handler: async (ctx) => {
    const { identity, orgId, userId } = await requireIdentity(ctx);
    const bots = await listAccessibleBots(ctx, {
      orgId,
      userId,
      includeAllForOrgAdmin: isOrganizationAdmin(identity),
    });

    return bots.sort(compareBotsByName);
  },
});

export const getMembers = query({
  args: {
    botId: v.id("bots"),
  },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId);

    const memberships = await ctx.db
      .query("botMemberships")
      .withIndex("by_bot_id", (q) => q.eq("botId", args.botId))
      .collect();

    return memberships.sort((a, b) => a.userId.localeCompare(b.userId));
  },
});

export const getCurrent = query({
  args: {},
  handler: async (ctx) => {
    const { bot, accessibleBots } = await getCurrentBot(ctx);

    return {
      currentBot: bot,
      bots: accessibleBots.sort(compareBotsByName),
    };
  },
});

export const ensureDefault = mutation({
  args: {},
  handler: async (ctx) => {
    const { orgId, userId } = await requireIdentity(ctx);

    const existingBots = await ctx.db
      .query("bots")
      .withIndex("by_organization_id", (q) => q.eq("organizationId", orgId))
      .collect();

    if (existingBots.length > 0) {
      const current = await getCurrentBot(ctx);
      if (current.bot) {
        await setCurrentBotSelection(ctx, {
          organizationId: orgId,
          userId,
          botId: current.bot._id,
        });
      }
      return current.bot ?? existingBots[0];
    }

    const botId = await ctx.db.insert("bots", {
      organizationId: orgId,
      name: "Main Bot",
      slug: "main-bot",
      createdBy: userId,
      isArchived: false,
    });

    await ctx.db.insert("botMemberships", {
      organizationId: orgId,
      botId,
      userId,
      role: "admin",
    });

    await setCurrentBotSelection(ctx, {
      organizationId: orgId,
      userId,
      botId,
    });

    return await ctx.db.get(botId);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { orgId, userId } = await requireOrganizationAdmin(ctx);

    const name = args.name.trim();
    if (!name) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Bot name is required.",
      });
    }

    const slug = await createUniqueSlug(ctx, orgId, name);
    const botId = await ctx.db.insert("bots", {
      organizationId: orgId,
      name,
      slug,
      description: args.description?.trim() || undefined,
      createdBy: userId,
      isArchived: false,
    });

    await ctx.db.insert("botMemberships", {
      organizationId: orgId,
      botId,
      userId,
      role: "admin",
    });

    await setCurrentBotSelection(ctx, {
      organizationId: orgId,
      userId,
      botId,
    });

    return await ctx.db.get(botId);
  },
});

export const setCurrent = mutation({
  args: {
    botId: v.id("bots"),
  },
  handler: async (ctx, args) => {
    const { orgId, userId } = await requireBotAccess(ctx, args.botId);

    await setCurrentBotSelection(ctx, {
      organizationId: orgId,
      userId,
      botId: args.botId,
    });
  },
});

export const addMember = mutation({
  args: {
    botId: v.id("bots"),
    userId: v.string(),
    role: botRoleValidator,
  },
  handler: async (ctx, args) => {
    const { identity, orgId, bot, userId: currentUserId } = await requireBotAccess(
      ctx,
      args.botId,
    );

    const existingMembership = isOrganizationAdmin(identity)
      ? null
      : await ctx.db
          .query("botMemberships")
          .withIndex("by_bot_id_and_user_id", (q) =>
            q.eq("botId", bot._id).eq("userId", currentUserId),
          )
          .unique();

    if (!isOrganizationAdmin(identity) && existingMembership?.role !== "admin") {
      throw new ConvexError({
        code: "UNAUTHORIZED",
        message: "Only bot admins can manage bot members.",
      });
    }

    const membership = await ctx.db
      .query("botMemberships")
      .withIndex("by_bot_id_and_user_id", (q) =>
        q.eq("botId", args.botId).eq("userId", args.userId),
      )
      .unique();

    if (membership) {
      if (membership.role === "admin" && args.role !== "admin") {
        await ensureBotHasAnotherAdmin(ctx, args.botId);
      }

      await ctx.db.patch(membership._id, { role: args.role });
      return membership._id;
    }

    return await ctx.db.insert("botMemberships", {
      organizationId: orgId,
      botId: args.botId,
      userId: args.userId,
      role: args.role,
    });
  },
});

export const removeMember = mutation({
  args: {
    botId: v.id("bots"),
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    const { identity, bot, userId: currentUserId } = await requireBotAccess(
      ctx,
      args.botId,
    );

    const existingMembership = isOrganizationAdmin(identity)
      ? null
      : await ctx.db
          .query("botMemberships")
          .withIndex("by_bot_id_and_user_id", (q) =>
            q.eq("botId", bot._id).eq("userId", currentUserId),
          )
          .unique();

    if (!isOrganizationAdmin(identity) && existingMembership?.role !== "admin") {
      throw new ConvexError({
        code: "UNAUTHORIZED",
        message: "Only bot admins can manage bot members.",
      });
    }

    const membership = await ctx.db
      .query("botMemberships")
      .withIndex("by_bot_id_and_user_id", (q) =>
        q.eq("botId", args.botId).eq("userId", args.userId),
      )
      .unique();

    if (!membership) {
      return null;
    }

    if (membership.role === "admin") {
      await ensureBotHasAnotherAdmin(ctx, args.botId);
    }

    await ctx.db.delete(membership._id);
    return membership._id;
  },
});
