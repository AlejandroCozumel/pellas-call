"use client";
import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";
import { api } from "@workspace/backend/_generated/api";
import {
  Sidebar,
  SidebarContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarGroup,
  SidebarGroupContent,
  SidebarRail,
  SidebarFooter,
} from "@workspace/ui/components/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { cn } from "@workspace/ui/lib/utils";
import {
  BotIcon,
  ChevronsUpDownIcon,
  InboxIcon,
  MoonIcon,
  PhoneCallIcon,
  SettingsIcon,
  SunIcon,
} from "lucide-react";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const customerSupportItems = [
  {
    title: "Call History",
    url: "/conversations",
    icon: InboxIcon,
  },
  {
    title: "Voice Flows",
    url: "/outreach",
    icon: PhoneCallIcon,
  },
];

const configurationItems = [
  {
    title: "Settings",
    url: "/settings",
    icon: SettingsIcon,
  },
];

export const DashboardSidebar = () => {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [isMounted, setIsMounted] = useState(false);
  const botState = useQuery(api.private.bots.getCurrent);
  const ensureDefaultBot = useMutation(api.private.bots.ensureDefault);
  const setCurrentBot = useMutation(api.private.bots.setCurrent);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (botState && botState.bots.length === 0) {
      void ensureDefaultBot({});
    }
  }, [botState, ensureDefaultBot]);

  const isActive = (url: string) => {
    if (url === "/") {
      return pathname === "/";
    }
    return pathname.startsWith(url);
  };

  const isDark = resolvedTheme === "dark";
  const currentBot = botState?.currentBot ?? null;
  const accessibleBots = botState?.bots ?? [];

  return (
    <Sidebar className="group" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg">
              <OrganizationSwitcher
                hidePersonal
                skipInvitationScreen
                appearance={{
                  elements: {
                    rootBox: "w-full! h-8!",
                    avatarBox: "size-4! rounded-sm!",
                    organizationSwitcherTrigger:
                      "w-full! justify-start! group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2!",
                    organizationPreview:
                      "group-data-[collapsible=icon]:justify-center! gap-2!",
                    organizationPreviewTextContainer:
                      "group-data-[collapsible=icon]:hidden! text-xs! font-medium! text-sidebar-foreground!",
                    organizationSwitcherTriggerIcon:
                      "group-data-[collapsible=icon]:hidden! ml-auto! text-sidebar-foreground!",
                  },
                }}
              />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="px-2 pt-2 group-data-[collapsible=icon]:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-xl border border-sidebar-border/70 bg-sidebar-accent/40 px-3 py-3 text-left shadow-sm transition-colors hover:bg-sidebar-accent/70 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none"
              >
                <div className="flex size-9 items-center justify-center rounded-lg bg-sidebar-primary/12 text-sidebar-primary">
                  <BotIcon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-sidebar-foreground">
                    {currentBot?.name ?? "Select bot"}
                  </p>
                  <p className="truncate text-xs text-sidebar-foreground/65">
                    {accessibleBots.length === 0
                      ? "Preparing workspace"
                      : `${accessibleBots.length} ${
                          accessibleBots.length === 1 ? "bot" : "bots"
                        } available`}
                  </p>
                </div>
                <ChevronsUpDownIcon className="size-4 text-sidebar-foreground/50" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              <DropdownMenuLabel className="flex items-center justify-between gap-3">
                <span>Switch Bot</span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  {accessibleBots.length}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup
                value={currentBot?._id}
                onValueChange={(value) =>
                  void setCurrentBot({ botId: value as never })
                }
              >
                {accessibleBots.map((bot) => (
                  <DropdownMenuRadioItem
                    key={bot._id}
                    value={bot._id}
                    className="flex items-start gap-3 py-2.5"
                  >
                    <div className="mt-0.5 flex size-7 items-center justify-center rounded-md bg-sidebar-accent text-sidebar-foreground">
                      <BotIcon className="size-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {bot.name}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {bot.description?.trim() || "Department bot workspace"}
                      </div>
                    </div>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Voice Operations</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {customerSupportItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive(item.url)}
                    tooltip={item.title}
                    className={cn(isActive(item.url) && "bg-sidebar-primary text-sidebar-primary-foreground font-medium") }
                  >
                    <Link href={item.url}>
                      <item.icon className="size-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Configurations</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {configurationItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive(item.url)}
                    tooltip={item.title}
                  >
                    <Link href={item.url}>
                      <item.icon className="size-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={() => setTheme(isDark ? "light" : "dark")}
              tooltip={isDark ? "Switch to light mode" : "Switch to dark mode"}
              type="button"
            >
              {isMounted && isDark ? (
                <SunIcon className="size-4" />
              ) : (
                <MoonIcon className="size-4" />
              )}
              <span className="group-data-[collapsible=icon]:hidden">
                {isMounted
                  ? isDark
                    ? "Light mode"
                    : "Dark mode"
                  : "Theme"}
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <UserButton
              showName
              appearance={{
                elements: {
                  rootBox: "w-full! h-8!",
                  userButtonTrigger:
                    "w-full! p-2! hover:bg-sidebar-accent! hover:text-sidebar-accent-foreground! group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2!",
                  userButtonBox:
                    "w-full! flex-row-reverse! justify-end! gap-2! group-data-[collapsible=icon]:justify-center! text-sidebar-foreground!",
                  userButtonOuterIdentifier:
                    "pl-0! group-data-[collapsible=icon]:hidden!",
                  avatarBox: "size-4!",
                },
              }}
            />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
};
