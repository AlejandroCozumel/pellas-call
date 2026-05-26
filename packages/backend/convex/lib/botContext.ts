import { ConvexError } from "convex/values";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

type Identity = NonNullable<Awaited<ReturnType<QueryCtx["auth"]["getUserIdentity"]>>>;
type AuthCtx = Pick<QueryCtx, "auth"> | Pick<MutationCtx, "auth"> | Pick<ActionCtx, "auth">;
type ReadCtx = QueryCtx | MutationCtx;
type WriteCtx = MutationCtx;

type CurrentBotResult = {
  identity: Identity;
  orgId: string;
  userId: string;
  bot: Doc<"bots"> | null;
  accessibleBots: Array<Doc<"bots">>;
};

const getOrganizationRole = (identity: Identity) => {
  if ("orgRole" in identity && typeof identity.orgRole === "string") {
    return identity.orgRole;
  }

  const claims = identity as Record<string, unknown>;

  if (typeof claims.org_role === "string") {
    return claims.org_role;
  }

  const org = claims.o;
  if (
    typeof org === "object" &&
    org !== null &&
    "rol" in org &&
    typeof org.rol === "string"
  ) {
    return org.rol;
  }

  return null;
};

export const isOrganizationAdmin = (identity: Identity) => {
  const role = getOrganizationRole(identity);
  return role === "org:admin" || role === "org:owner";
};

export const slugifyBotName = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "bot";

export const requireIdentity = async (ctx: AuthCtx) => {
  const identity = await ctx.auth.getUserIdentity();

  if (identity === null) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "User not found.",
    });
  }

  if (typeof identity.orgId !== "string" || identity.orgId.length === 0) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Organization not found.",
    });
  }

  if (typeof identity.subject !== "string" || identity.subject.length === 0) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "User not found.",
    });
  }

  const orgId = identity.orgId;

  return {
    identity,
    orgId,
    userId: identity.subject,
  };
};

export const listAccessibleBots = async (
  ctx: ReadCtx,
  args: {
    orgId: string;
    userId: string;
    includeAllForOrgAdmin?: boolean;
  },
) => {
  const memberships = await ctx.db
    .query("botMemberships")
    .withIndex("by_organization_id_and_user_id", (q) =>
      q.eq("organizationId", args.orgId).eq("userId", args.userId),
    )
    .collect();

  if (memberships.length > 0) {
    const bots = await Promise.all(
      memberships.map((membership) => ctx.db.get(membership.botId)),
    );

    return bots.filter(
      (bot): bot is Doc<"bots"> =>
        bot !== null && bot.organizationId === args.orgId && !bot.isArchived,
    );
  }

  if (!args.includeAllForOrgAdmin) {
    return [];
  }

  return await ctx.db
    .query("bots")
    .withIndex("by_organization_id", (q) => q.eq("organizationId", args.orgId))
    .collect()
    .then((bots) => bots.filter((bot) => !bot.isArchived));
};

export const getCurrentBot = async (ctx: ReadCtx): Promise<CurrentBotResult> => {
  const { identity, orgId, userId } = await requireIdentity(ctx);
  const accessibleBots = await listAccessibleBots(ctx, {
    orgId,
    userId,
    includeAllForOrgAdmin: isOrganizationAdmin(identity),
  });

  if (accessibleBots.length === 0) {
    return {
      identity,
      orgId,
      userId,
      bot: null,
      accessibleBots,
    };
  }

  const selection = await ctx.db
    .query("userSelections")
    .withIndex("by_organization_id_and_user_id", (q) =>
      q.eq("organizationId", orgId).eq("userId", userId),
    )
    .unique();

  const selectedBot =
    selection?.currentBotId === undefined
      ? null
      : accessibleBots.find((bot) => bot._id === selection.currentBotId) ?? null;

  return {
    identity,
    orgId,
    userId,
    bot: selectedBot ?? accessibleBots[0] ?? null,
    accessibleBots,
  };
};

export const requireCurrentBot = async (ctx: ReadCtx) => {
  const result = await getCurrentBot(ctx);

  if (result.bot === null) {
    throw new ConvexError({
      code: "FAILED_PRECONDITION",
      message: "No bot selected.",
    });
  }

  return {
    ...result,
    bot: result.bot,
  };
};

export const requireBotAccess = async (
  ctx: ReadCtx,
  botId: Id<"bots">,
) => {
  const { identity, orgId, userId } = await requireIdentity(ctx);
  const accessibleBots = await listAccessibleBots(ctx, {
    orgId,
    userId,
    includeAllForOrgAdmin: isOrganizationAdmin(identity),
  });
  const bot = accessibleBots.find((entry) => entry._id === botId) ?? null;

  if (bot === null) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "You do not have access to this bot.",
    });
  }

  return { identity, orgId, userId, bot, accessibleBots };
};

export const requireOrganizationAdmin = async (ctx: ReadCtx | AuthCtx) => {
  const { identity, orgId, userId } = await requireIdentity(ctx);

  if (!isOrganizationAdmin(identity)) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Organization admin access is required.",
    });
  }

  return { identity, orgId, userId };
};

export const setCurrentBotSelection = async (
  ctx: WriteCtx,
  args: {
    organizationId: string;
    userId: string;
    botId: Id<"bots">;
  },
) => {
  const existing = await ctx.db
    .query("userSelections")
    .withIndex("by_organization_id_and_user_id", (q) =>
      q.eq("organizationId", args.organizationId).eq("userId", args.userId),
    )
    .unique();

  if (existing) {
    await ctx.db.patch(existing._id, { currentBotId: args.botId });
    return existing._id;
  }

  return await ctx.db.insert("userSelections", {
    organizationId: args.organizationId,
    userId: args.userId,
    currentBotId: args.botId,
  });
};
