"use client";

import { useEffect, useMemo, useState } from "react";
import { useOrganization, useUser } from "@clerk/nextjs";
import { api } from "@workspace/backend/_generated/api";
import type { Id } from "@workspace/backend/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import {
  BotIcon,
  LoaderIcon,
  MailIcon,
  PlusIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AvatarStylePicker } from "../components/avatar-style-picker";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { Input } from "@workspace/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@workspace/ui/components/tabs";
import { Textarea } from "@workspace/ui/components/textarea";
import { cn } from "@workspace/ui/lib/utils";

type BotRoleValue = "none" | "member" | "admin";
type OrganizationRoleValue = "org:member" | "org:admin";
type OrganizationResource = NonNullable<ReturnType<typeof useOrganization>["organization"]>;
type OrganizationMembershipResource = Awaited<
  ReturnType<OrganizationResource["getMemberships"]>
>["data"][number];
type OrganizationInvitationResource = Awaited<
  ReturnType<OrganizationResource["getInvitations"]>
>["data"][number];

const getMemberLabel = (membership: OrganizationMembershipResource) => {
  const firstName = membership.publicUserData?.firstName?.trim() ?? "";
  const lastName = membership.publicUserData?.lastName?.trim() ?? "";
  const fullName = `${firstName} ${lastName}`.trim();

  return fullName || membership.publicUserData?.identifier || membership.publicUserData?.userId || "Unknown member";
};

const isOrganizationAdminRole = (role: string | undefined) =>
  role === "org:admin" || role === "org:owner";

export const SettingsView = () => {
  const { user } = useUser();
  const { isLoaded: isOrganizationLoaded, organization } = useOrganization();

  const botState = useQuery(api.private.bots.getCurrent);
  const createBot = useMutation(api.private.bots.create);
  const addBotMember = useMutation(api.private.bots.addMember);
  const removeBotMember = useMutation(api.private.bots.removeMember);

  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [botName, setBotName] = useState("");
  const [botDescription, setBotDescription] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrganizationRoleValue>("org:member");
  const [isCreatingBot, setIsCreatingBot] = useState(false);
  const [isInvitingMember, setIsInvitingMember] = useState(false);
  const [pendingMemberUserId, setPendingMemberUserId] = useState<string | null>(null);
  const [pendingInvitationId, setPendingInvitationId] = useState<string | null>(null);
  const [pendingOrganizationMemberUserId, setPendingOrganizationMemberUserId] = useState<string | null>(null);
  const [organizationMembers, setOrganizationMembers] = useState<OrganizationMembershipResource[]>([]);
  const [organizationInvitations, setOrganizationInvitations] = useState<OrganizationInvitationResource[]>([]);
  const [isLoadingOrganizationData, setIsLoadingOrganizationData] = useState(true);
  const [activeTab, setActiveTab] = useState("bots");

  const bots = botState?.bots ?? [];
  const currentBot = botState?.currentBot ?? null;

  useEffect(() => {
    if (!selectedBotId || !bots.some((bot) => bot._id === selectedBotId)) {
      setSelectedBotId(currentBot?._id ?? bots[0]?._id ?? null);
    }
  }, [bots, currentBot?._id, selectedBotId]);

  const selectedBot = useMemo(
    () => bots.find((bot) => bot._id === selectedBotId) ?? null,
    [bots, selectedBotId],
  );

  const botMembers = useQuery(
    api.private.bots.getMembers,
    selectedBotId ? { botId: selectedBotId as Id<"bots"> } : "skip",
  );

  const appearanceSettings = useQuery(
    api.private.appearanceSettings.getOne,
    currentBot ? {} : "skip",
  );

  const loadOrganizationData = async () => {
    if (!organization) {
      setOrganizationMembers([]);
      setOrganizationInvitations([]);
      setIsLoadingOrganizationData(false);
      return;
    }

    setIsLoadingOrganizationData(true);

    try {
      const memberships = await organization.getMemberships({ pageSize: 100 });
      const currentMembership = memberships.data.find(
        (membership) => membership.publicUserData?.userId === user?.id,
      );
      const invitations = isOrganizationAdminRole(currentMembership?.role)
        ? await organization.getInvitations({
            pageSize: 100,
            status: ["pending"],
          })
        : { data: [] };

      setOrganizationMembers(memberships.data);
      setOrganizationInvitations(invitations.data);
    } catch {
      toast.error("Failed to load organization members.");
    } finally {
      setIsLoadingOrganizationData(false);
    }
  };

  useEffect(() => {
    if (!isOrganizationLoaded) {
      return;
    }

    void loadOrganizationData();
  }, [isOrganizationLoaded, organization?.id]);

  const currentOrganizationMembership = useMemo(
    () =>
      organizationMembers.find(
        (membership) => membership.publicUserData?.userId === user?.id,
      ) ?? null,
    [organizationMembers, user?.id],
  );

  const isOrganizationAdmin = isOrganizationAdminRole(
    currentOrganizationMembership?.role,
  );

  const botMembershipByUserId = useMemo(() => {
    return new Map((botMembers ?? []).map((membership) => [membership.userId, membership]));
  }, [botMembers]);

  const botAdminCount = useMemo(
    () =>
      (botMembers ?? []).filter((membership) => membership.role === "admin")
        .length,
    [botMembers],
  );

  const organizationAdminCount = useMemo(
    () =>
      organizationMembers.filter((membership) =>
        isOrganizationAdminRole(membership.role),
      ).length,
    [organizationMembers],
  );

  const settingsTabs = [
    {
      value: "bots",
      label: "Bots",
      description: "Departments, routing, and per-bot access",
      icon: BotIcon,
    },
    {
      value: "organization",
      label: "Organization",
      description: "Members, invitations, and org roles",
      icon: UsersIcon,
    },
    {
      value: "appearance",
      label: "Appearance",
      description: "Visual settings for the current bot",
      icon: ShieldCheckIcon,
    },
  ] as const;

  const handleCreateBot = async () => {
    const name = botName.trim();

    if (!name) {
      toast.error("Bot name is required.");
      return;
    }

    setIsCreatingBot(true);

    try {
      const bot = await createBot({
        name,
        description: botDescription.trim() || undefined,
      });

      setBotName("");
      setBotDescription("");
      setSelectedBotId(bot?._id ?? null);
      toast.success("Bot created.");
    } catch {
      toast.error("Failed to create bot.");
    } finally {
      setIsCreatingBot(false);
    }
  };

  const handleInviteMember = async () => {
    if (!organization) {
      return;
    }

    const emailAddress = inviteEmail.trim();

    if (!emailAddress) {
      toast.error("Email address is required.");
      return;
    }

    setIsInvitingMember(true);

    try {
      await organization.inviteMember({
        emailAddress,
        role: inviteRole,
      });

      setInviteEmail("");
      toast.success("Invitation sent.");
      await loadOrganizationData();
    } catch {
      toast.error("Failed to send invitation.");
    } finally {
      setIsInvitingMember(false);
    }
  };

  const handleRevokeInvitation = async (
    invitation: OrganizationInvitationResource,
  ) => {
    setPendingInvitationId(invitation.id);

    try {
      await invitation.revoke();
      toast.success("Invitation revoked.");
      await loadOrganizationData();
    } catch {
      toast.error("Failed to revoke invitation.");
    } finally {
      setPendingInvitationId(null);
    }
  };

  const handleBotAccessChange = async (
    membership: OrganizationMembershipResource,
    nextRole: BotRoleValue,
  ) => {
    const userId = membership.publicUserData?.userId;

    if (!selectedBotId || !userId) {
      return;
    }

    if (isOrganizationAdminRole(membership.role)) {
      toast.info("Organization admins already have access to every bot.");
      return;
    }

    const currentBotMembership = botMembershipByUserId.get(userId);

    if (
      currentBotMembership?.role === "admin" &&
      nextRole !== "admin" &&
      botAdminCount <= 1
    ) {
      toast.error("Each bot must keep at least one admin.");
      return;
    }

    setPendingMemberUserId(userId);

    try {
      if (nextRole === "none") {
        await removeBotMember({
          botId: selectedBotId as Id<"bots">,
          userId,
        });
      } else {
        await addBotMember({
          botId: selectedBotId as Id<"bots">,
          userId,
          role: nextRole,
        });
      }

      toast.success("Bot access updated.");
    } catch {
      toast.error("Failed to update bot access.");
    } finally {
      setPendingMemberUserId(null);
    }
  };

  const handleOrganizationRoleChange = async (
    membership: OrganizationMembershipResource,
    nextRole: OrganizationRoleValue,
  ) => {
    if (membership.role === nextRole) {
      return;
    }

    if (
      isOrganizationAdminRole(membership.role) &&
      !isOrganizationAdminRole(nextRole) &&
      organizationAdminCount <= 1
    ) {
      toast.error("The organization must keep at least one admin.");
      return;
    }

    const userId = membership.publicUserData?.userId;
    setPendingOrganizationMemberUserId(userId ?? membership.id);

    try {
      await membership.update({ role: nextRole });
      toast.success("Organization role updated.");
      await loadOrganizationData();
    } catch {
      toast.error("Failed to update organization role.");
    } finally {
      setPendingOrganizationMemberUserId(null);
    }
  };

  const handleRemoveOrganizationMember = async (
    membership: OrganizationMembershipResource,
  ) => {
    if (
      isOrganizationAdminRole(membership.role) &&
      organizationAdminCount <= 1
    ) {
      toast.error("The organization must keep at least one admin.");
      return;
    }

    const userId = membership.publicUserData?.userId;
    setPendingOrganizationMemberUserId(userId ?? membership.id);

    try {
      await membership.destroy();
      toast.success("Member removed from organization.");
      await loadOrganizationData();
    } catch {
      toast.error("Failed to remove organization member.");
    } finally {
      setPendingOrganizationMemberUserId(null);
    }
  };

  const isLoadingBots = botState === undefined;
  const isLoadingAppearance = currentBot !== null && appearanceSettings === undefined;

  if (isLoadingBots) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-y-2 bg-muted p-8">
        <LoaderIcon className="animate-spin text-muted-foreground" />
        <p className="text-muted-foreground">Loading settings...</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-muted p-8">
      <div className="mx-auto w-full max-w-6xl space-y-2">
        <h1 className="text-2xl md:text-4xl">Workspace Settings</h1>
        <p className="text-muted-foreground">
          Manage bots, assign team access, invite organization members, and customize the active bot.
        </p>
      </div>

      <div className="mx-auto mt-6 w-full max-w-6xl">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-6">
          <div className="rounded-3xl border bg-background/85 p-2.5 shadow-sm backdrop-blur">
            <TabsList className="grid h-auto w-full grid-cols-1 gap-3 bg-transparent p-0 md:grid-cols-3">
              {settingsTabs.map((tab) => {
                const Icon = tab.icon;

                return (
                  <TabsTrigger
                    key={tab.value}
                    value={tab.value}
                    className={cn(
                      "h-auto items-start justify-start rounded-2xl border border-border/70 bg-muted/35 px-4 py-3 text-left shadow-none",
                      "data-[state=active]:border-primary/25 data-[state=active]:bg-gradient-to-br data-[state=active]:from-primary/12 data-[state=active]:to-background data-[state=active]:shadow-sm",
                    )}
                  >
                    <div className="flex w-full items-start gap-3">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-background text-foreground shadow-sm ring-1 ring-border/60">
                        <Icon className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold">{tab.label}</div>
                        <div className="mt-0.5 text-xs leading-4.5 text-muted-foreground">
                          {tab.description}
                        </div>
                      </div>
                    </div>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>

          <TabsContent value="bots" className="space-y-6">
            <div className="grid gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
              <Card className="gap-0 overflow-hidden py-0">
                <CardHeader className="border-b py-6">
                  <CardTitle>Bot Workspaces</CardTitle>
                  <CardDescription>
                    Each bot is an independent department workspace inside this organization.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5 py-6">
                  {isOrganizationAdmin ? (
                    <div className="space-y-3 rounded-xl border bg-muted/40 p-4">
                      <div className="space-y-1">
                        <h3 className="font-medium">Create a bot</h3>
                        <p className="text-sm text-muted-foreground">
                          New bots get isolated settings, conversations, channels, and embeds.
                        </p>
                      </div>
                      <Input
                        placeholder="Marketing Bot"
                        value={botName}
                        onChange={(event) => setBotName(event.target.value)}
                      />
                      <Textarea
                        placeholder="Optional description"
                        value={botDescription}
                        onChange={(event) =>
                          setBotDescription(event.target.value)
                        }
                      />
                      <Button
                        className="w-full"
                        onClick={handleCreateBot}
                        disabled={isCreatingBot}
                      >
                        <PlusIcon className="size-4" />
                        {isCreatingBot ? "Creating..." : "Create bot"}
                      </Button>
                    </div>
                  ) : (
                    <div className="rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground">
                      Only organization admins can create bots.
                    </div>
                  )}

                  <div className="space-y-2">
                    {bots.map((bot) => {
                      const isSelected = bot._id === selectedBotId;
                      return (
                        <button
                          key={bot._id}
                          type="button"
                          onClick={() => setSelectedBotId(bot._id)}
                          className={cn(
                            "flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                            isSelected
                              ? "border-primary bg-primary/6"
                              : "border-border bg-background hover:bg-accent/40",
                          )}
                        >
                          <div
                            className={cn(
                              "mt-0.5 flex size-9 items-center justify-center rounded-lg",
                              isSelected
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            <BotIcon className="size-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="truncate font-medium">{bot.name}</p>
                              {bot._id === currentBot?._id && (
                                <Badge variant="secondary">Current</Badge>
                              )}
                            </div>
                            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                              {bot.description?.trim() ||
                                "Independent bot workspace for a specific department or flow."}
                            </p>
                          </div>
                        </button>
                      );
                    })}

                    {bots.length === 0 && (
                      <div className="rounded-xl border border-dashed bg-background px-4 py-6 text-sm text-muted-foreground">
                        No bots found yet.
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="gap-0 overflow-hidden py-0">
                <CardHeader className="border-b py-6">
                  <CardTitle>
                    {selectedBot ? `${selectedBot.name} Access` : "Bot Access"}
                  </CardTitle>
                  <CardDescription>
                    Assign which organization members can access this bot and what level of control they have.
                  </CardDescription>
                </CardHeader>
                <CardContent className="py-6">
                  {!selectedBot ? (
                    <div className="rounded-xl border border-dashed bg-muted/30 px-4 py-10 text-center text-sm text-muted-foreground">
                      Select a bot to manage its access rules.
                    </div>
                  ) : isLoadingOrganizationData ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
                      <LoaderIcon className="size-4 animate-spin" />
                      <span>Loading organization members...</span>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {organizationMembers.map((membership) => {
                        const userId = membership.publicUserData?.userId;
                        const botMembership =
                          userId === undefined
                            ? undefined
                            : botMembershipByUserId.get(userId);
                        const accessValue: BotRoleValue = isOrganizationAdminRole(
                          membership.role,
                        )
                          ? "admin"
                          : botMembership?.role ?? "none";
                        const isCurrentUser = membership.publicUserData?.userId === user?.id;
                        const isPending = pendingMemberUserId === userId;

                        return (
                          <div
                            key={membership.id}
                            className="grid gap-3 rounded-xl border bg-background px-4 py-4 md:grid-cols-[minmax(0,1fr)_180px]"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate font-medium">
                                  {getMemberLabel(membership)}
                                </p>
                                {isCurrentUser && (
                                  <Badge variant="secondary">You</Badge>
                                )}
                                <Badge
                                  variant={
                                    isOrganizationAdminRole(membership.role)
                                      ? "default"
                                      : "outline"
                                  }
                                >
                                  {membership.role.replace("org:", "")}
                                </Badge>
                              </div>
                              <p className="mt-1 truncate text-sm text-muted-foreground">
                                {membership.publicUserData?.identifier ||
                                  membership.publicUserData?.userId ||
                                  "No email available"}
                              </p>
                            </div>

                            {isOrganizationAdminRole(membership.role) ? (
                              <div className="flex items-center justify-start md:justify-end">
                                <Badge variant="secondary">All bots</Badge>
                              </div>
                            ) : (
                              <div className="flex items-center md:justify-end">
                                <Select
                                  value={accessValue}
                                  onValueChange={(value) =>
                                    void handleBotAccessChange(
                                      membership,
                                      value as BotRoleValue,
                                    )
                                  }
                                  disabled={isPending}
                                >
                                  <SelectTrigger className="w-full md:w-40">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="none">No access</SelectItem>
                                    <SelectItem value="member">Member</SelectItem>
                                    <SelectItem value="admin">Admin</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {organizationMembers.length === 0 && (
                        <div className="rounded-xl border border-dashed bg-muted/30 px-4 py-10 text-center text-sm text-muted-foreground">
                          No organization members found yet.
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="organization" className="space-y-6">
            <div className="grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
              <Card className="gap-0 overflow-hidden py-0">
                <CardHeader className="border-b py-6">
                  <CardTitle>Invite Members</CardTitle>
                  <CardDescription>
                    Bring new users into the organization before assigning them to specific bots.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 py-6">
                  {isOrganizationAdmin ? (
                    <>
                      <Input
                        type="email"
                        placeholder="person@company.com"
                        value={inviteEmail}
                        onChange={(event) => setInviteEmail(event.target.value)}
                      />
                      <Select
                        value={inviteRole}
                        onValueChange={(value) =>
                          setInviteRole(value as OrganizationRoleValue)
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="org:member">Org member</SelectItem>
                          <SelectItem value="org:admin">Org admin</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        className="w-full"
                        onClick={handleInviteMember}
                        disabled={isInvitingMember}
                      >
                        <MailIcon className="size-4" />
                        {isInvitingMember ? "Sending..." : "Send invitation"}
                      </Button>
                    </>
                  ) : (
                    <div className="rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground">
                      Only organization admins can invite or manage members.
                    </div>
                  )}

                  <div className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
                    Organization admins automatically have visibility across all bots. Regular members only see bots explicitly assigned to them.
                  </div>
                </CardContent>
              </Card>

              <div className="space-y-6">
                <Card className="gap-0 overflow-hidden py-0">
                  <CardHeader className="border-b py-6">
                    <CardTitle>Organization Members</CardTitle>
                    <CardDescription>
                      Current members and their Clerk organization roles.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="py-6">
                    {isLoadingOrganizationData ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
                        <LoaderIcon className="size-4 animate-spin" />
                        <span>Loading members...</span>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {organizationMembers.map((membership) => (
                        <div
                          key={membership.id}
                          className="flex flex-col gap-2 rounded-xl border bg-background px-4 py-4 md:flex-row md:items-center md:justify-between"
                        >
                          <div className="min-w-0">
                              <p className="truncate font-medium">
                                {getMemberLabel(membership)}
                              </p>
                              <p className="truncate text-sm text-muted-foreground">
                                {membership.publicUserData?.identifier ||
                                  membership.publicUserData?.userId ||
                                  "No email available"}
                              </p>
                            </div>
                            {isOrganizationAdmin ? (
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                <Select
                                  value={membership.role as OrganizationRoleValue}
                                  onValueChange={(value) =>
                                    void handleOrganizationRoleChange(
                                      membership,
                                      value as OrganizationRoleValue,
                                    )
                                  }
                                  disabled={
                                    pendingOrganizationMemberUserId ===
                                    (membership.publicUserData?.userId ??
                                      membership.id)
                                  }
                                >
                                  <SelectTrigger className="w-full sm:w-40">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="org:member">
                                      Org member
                                    </SelectItem>
                                    <SelectItem value="org:admin">
                                      Org admin
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                                <Button
                                  variant="outline"
                                  size="icon-sm"
                                  onClick={() =>
                                    void handleRemoveOrganizationMember(
                                      membership,
                                    )
                                  }
                                  disabled={
                                    pendingOrganizationMemberUserId ===
                                    (membership.publicUserData?.userId ??
                                      membership.id)
                                  }
                                >
                                  <Trash2Icon className="size-4" />
                                </Button>
                              </div>
                            ) : (
                              <Badge
                                variant={
                                  isOrganizationAdminRole(membership.role)
                                    ? "default"
                                    : "outline"
                                }
                              >
                                {membership.role.replace("org:", "")}
                              </Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="gap-0 overflow-hidden py-0">
                  <CardHeader className="border-b py-6">
                    <CardTitle>Pending Invitations</CardTitle>
                    <CardDescription>
                      Invitations sent but not yet accepted.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="py-6">
                    {isLoadingOrganizationData ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
                        <LoaderIcon className="size-4 animate-spin" />
                        <span>Loading invitations...</span>
                      </div>
                    ) : organizationInvitations.length === 0 ? (
                      <div className="rounded-xl border border-dashed bg-muted/30 px-4 py-8 text-center text-sm text-muted-foreground">
                        No pending invitations.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {organizationInvitations.map((invitation) => (
                          <div
                            key={invitation.id}
                            className="flex flex-col gap-3 rounded-xl border bg-background px-4 py-4 md:flex-row md:items-center md:justify-between"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {invitation.emailAddress}
                              </p>
                              <p className="text-sm text-muted-foreground">
                                Role: {invitation.role.replace("org:", "")}
                              </p>
                            </div>
                            {isOrganizationAdmin && (
                              <Button
                                variant="outline"
                                onClick={() => void handleRevokeInvitation(invitation)}
                                disabled={pendingInvitationId === invitation.id}
                              >
                                {pendingInvitationId === invitation.id
                                  ? "Revoking..."
                                  : "Revoke"}
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="appearance" className="space-y-6">
            <Card className="gap-0 overflow-hidden py-0">
              <CardHeader className="border-b py-6">
                <CardTitle>Avatar Style</CardTitle>
                <CardDescription>
                  Customize how contact avatars look across the currently selected bot.
                </CardDescription>
              </CardHeader>
              <CardContent className="py-6">
                {currentBot === null ? (
                  <div className="rounded-xl border border-dashed bg-muted/30 px-4 py-10 text-center text-sm text-muted-foreground">
                    No bot is currently selected.
                  </div>
                ) : isLoadingAppearance ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
                    <LoaderIcon className="size-4 animate-spin" />
                    <span>Loading appearance settings...</span>
                  </div>
                ) : (
                  <AvatarStylePicker
                    initialStyle={appearanceSettings?.avatarStyle ?? "micah"}
                  />
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};
