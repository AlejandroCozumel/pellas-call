import { api } from "@workspace/backend/_generated/api";
import { useInifniteScroll } from "@workspace/ui/hooks/use-infnite-scroll";
import { InfiniteScrollTrigger } from "@workspace/ui/components/infinite-scrol-trigger";
import { ConversationStatusIcon } from "@workspace/ui/components/conversation-status-icon";
import { Badge } from "@workspace/ui/components/badge";
import { DicebearAvatar } from "@workspace/ui/components/dicebear-avatar";
import { useAvatarStyle } from "@/modules/settings/hooks/use-avatar-style";
import { ScrollArea } from "@workspace/ui/components/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { cn } from "@workspace/ui/lib/utils";
import { usePaginatedQuery } from "convex/react";
import { formatDistanceToNow } from "date-fns";
import { useAtomValue, useSetAtom } from "jotai/react";
import {
  ArrowRightIcon,
  ArrowUpIcon,
  CheckIcon,
  CornerUpLeftIcon,
  ListIcon,
  PhoneCallIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";
import { statusFilterAtom } from "../../atoms";
import { Skeleton } from "@workspace/ui/components/skeleton";

export const ConversationsPanel = () => {
  const pathname = usePathname();

  const avatarStyle = useAvatarStyle();
  const statusFilter = useAtomValue(statusFilterAtom);
  const setStatusFilter = useSetAtom(statusFilterAtom);

  const conversations = usePaginatedQuery(
    api.private.conversations.getMany,
    {
      status: statusFilter === "all" ? undefined : statusFilter,
      source: "voice",
    },
    {
      initialNumItems: 10,
    },
  );

  const {
    topElementRef,
    handleLoadMore,
    canLoadMore,
    isLoadingMore,
    isLoadingFirstPage,
  } = useInifniteScroll({
    status: conversations.status,
    loadMore: conversations.loadMore,
    loadSize: 10,
  });

  return (
    <div className="flex h-full w-full flex-col bg-background text-sidebar-foreground">
      <div className="flex flex-col gap-3.5 border-b p-2">
        <div className="flex items-center gap-2">
          <Select
            defaultValue="all"
            onValueChange={(value) =>
              setStatusFilter(
                value as "unresolved" | "escalated" | "resolved" | "all",
              )
            }
            value={statusFilter}
          >
            <SelectTrigger className="h-8 flex-1 border-none px-1.5 shadow-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-0">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                <div className="flex items-center gap-2">
                  <ListIcon className="size-4" />
                  <span>All statuses</span>
                </div>
              </SelectItem>
              <SelectItem value="unresolved">
                <div className="flex items-center gap-2">
                  <ArrowRightIcon className="size-4" />
                  <span>Unresolved</span>
                </div>
              </SelectItem>
              <SelectItem value="escalated">
                <div className="flex items-center gap-2">
                  <ArrowUpIcon className="size-4" />
                  <span>Escalated</span>
                </div>
              </SelectItem>
              <SelectItem value="resolved">
                <div className="flex items-center gap-2">
                  <CheckIcon className="size-4" />
                  <span>Resolved</span>
                </div>
              </SelectItem>
            </SelectContent>
          </Select>

          <div className="flex h-8 flex-1 items-center gap-2 rounded-md px-1.5 text-sm text-muted-foreground">
            <PhoneCallIcon className="size-4" />
            <span>Voice Calls</span>
          </div>
        </div>
      </div>
      {isLoadingFirstPage ? (
        <SkeletonConversations />
      ) : (
        <ScrollArea className="max-h-[calc(100vh-53px)]">
          <div className="flex w-full flex-1 flex-col text-sm">
            {conversations.results.map((conversation) => {
              const isLastMessageFromOperator =
                conversation.lastMessage?.message?.role !== "user";

              const contactLabel =
                conversation.contactSession.phoneNumber ||
                conversation.contactSession.email ||
                "Voice call contact";

              return (
                <Link
                  href={`/conversations/${conversation._id}`}
                  key={conversation._id}
                  className={cn(
                    "relative flex cursor-pointer items-start gap-3 border-b p-4 py-5 text-sm leading-tight hover:bg-accent hover:text-accent-foreground",
                    pathname === `/conversations/${conversation._id}` &&
                      "bg-accent text-accent-foreground",
                  )}
                >
                  <div
                    className={cn(
                      "-translate-y-1/2 absolute top-1/2 left-0 h-[64%] w-1 rounded-r-full bg-neutral-300 opacity-0 transition-opacity",
                      pathname === `/conversations/${conversation._id}` &&
                        "opacity-100",
                    )}
                  />
                  <DicebearAvatar
                    seed={conversation.contactSession._id}
                    size={40}
                    className="shrink-0"
                    style={avatarStyle}
                  />
                  <div className="flex-1">
                    <div className="flex w-full items-center gap-2">
                      <span className="truncate font-bold">
                        {conversation.contactSession.name}
                      </span>
                      <Badge variant="outline" className="gap-1 bg-background text-[10px]">
                        <PhoneCallIcon className="size-3" />
                        Voice
                      </Badge>
                      <span className="ml-auto shrink-0 text-muted-foreground text-sm">
                        {formatDistanceToNow(conversation._creationTime)}
                      </span>
                    </div>
                    {contactLabel ? (
                      <div className="mt-1 line-clamp-1 text-muted-foreground text-xs">
                        {contactLabel}
                      </div>
                    ) : null}
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <div className="flex w-0 grow items-center gap-1">
                        <CornerUpLeftIcon className="size-3 shrink-0 text-muted-foreground" />
                        <span
                          className={cn(
                            "line-clamp-1 text-muted-foreground text-sm",
                            conversation.status === "escalated" &&
                              (!isLastMessageFromOperator ||
                                !conversation.lastMessage?.text) &&
                              "font-bold text-red-500",
                          )}
                        >
                          {conversation.lastMessage?.text ||
                            (conversation.status === "escalated"
                              ? "User is waiting for your response"
                              : "")}
                        </span>
                      </div>
                      <ConversationStatusIcon status={conversation.status} />
                    </div>
                  </div>
                </Link>
              );
            })}
            <InfiniteScrollTrigger
              canLoadMore={canLoadMore}
              isLoadingMore={isLoadingMore}
              onLoadMore={handleLoadMore}
              ref={topElementRef}
            />
          </div>
        </ScrollArea>
      )}
    </div>
  );
};

export const SkeletonConversations = () => {
  return (
    <div className="flex min-h-0 flex-col gap-2 overflow-auto">
      <div className="relative flex w-full flex-col p-2">
        <div className="w-full space-y-2">
          {Array.from({ length: 8 }).map((_, index) => (
            <div className="flex items-start gap-3 rounded-lg p-4" key={index}>
              <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1">
                <div className="flex w-full items-center gap-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="ml-auto h-3 w-12 shrink-0" />
                </div>
                <div className="mt-2">
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
