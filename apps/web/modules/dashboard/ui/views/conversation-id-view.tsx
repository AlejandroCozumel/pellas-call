"use client";

import { api } from "@workspace/backend/_generated/api";
import { Id } from "@workspace/backend/_generated/dataModel";
import { Button } from "@workspace/ui/components/button";
import { useMutation, useQuery } from "convex/react";
import {
  CheckCircleIcon,
  MoreHorizontalIcon,
  PhoneCallIcon,
  UserIcon,
} from "lucide-react";
import { Badge } from "@workspace/ui/components/badge";
import {
  AIConversation,
  AIConversationContent,
  AIConversationScrollButton,
} from "@workspace/ui/components/ai/conversation";
import {
  AIMessage,
  AIMessageContent,
} from "@workspace/ui/components/ai/message";
import { AIResponse } from "@workspace/ui/components/ai/response";
import { AIThinkingIndicator } from "@workspace/ui/components/ai/thinking-indicator";
import { useThreadMessages, toUIMessages } from "@convex-dev/agent/react";
import { Fragment } from "react";
import { DicebearAvatar } from "@workspace/ui/components/dicebear-avatar";
import { useAvatarStyle } from "@/modules/settings/hooks/use-avatar-style";
import { ConversationStatusButton } from "../components/conversation-status-button";
import { useState } from "react";
import { useInifniteScroll } from "@workspace/ui/hooks/use-infnite-scroll";
import { InfiniteScrollTrigger } from "@workspace/ui/components/infinite-scrol-trigger";
import { cn } from "@workspace/ui/lib/utils";
import { Skeleton } from "@workspace/ui/components/skeleton";

export const ConversationIdVIew = ({
  conversationId,
}: {
  conversationId: string;
}) => {
  const isValidConversationId = /^[a-z0-9]{8,}$/.test(conversationId);

  const conversation = useQuery(
    api.private.conversations.getOne,
    isValidConversationId
      ? {
          conversationId: conversationId as Id<"conversations">,
        }
      : "skip",
  );

  const avatarStyle = useAvatarStyle();

  const messages = useThreadMessages(
    api.private.messages.getMany,
    conversation?.threadId ? { threadId: conversation.threadId } : "skip",
    { initialNumItems: 10 },
  );

  const { topElementRef, handleLoadMore, canLoadMore, isLoadingMore } =
    useInifniteScroll({
      status: messages.status,
      loadMore: messages.loadMore,
      loadSize: 10,
    });

  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const updateConversationStatus = useMutation(
    api.private.conversations.updateStatus,
  );
  const sourceLabel = "Voice Call";

  const handleToggleStatus = async () => {
    if (!conversation || !isValidConversationId) {
      return;
    }

    setIsUpdatingStatus(true);

    let newStatus: "unresolved" | "resolved" | "escalated";

    if (conversation.status === "unresolved") {
      newStatus = "escalated";
    } else if (conversation.status === "escalated") {
      newStatus = "resolved";
    } else {
      newStatus = "unresolved";
    }

    try {
      await updateConversationStatus({
        conversationId: conversationId as Id<"conversations">,
        status: newStatus,
      });
    } catch (error) {
      console.error(error);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  if (!isValidConversationId) {
    return (
      <div className="flex h-full items-center justify-center bg-muted p-6">
        <div className="w-full max-w-md rounded-xl border bg-background p-6 text-center">
          <h2 className="font-semibold text-lg">Conversation not found</h2>
          <p className="mt-2 text-muted-foreground text-sm">
            This conversation link is invalid or no longer exists.
          </p>
        </div>
      </div>
    );
  }

  if (conversation === undefined || messages.status === "LoadingFirstPage") {
    return <ConversationIdViewLoading />;
  }

  return (
    <div className="flex h-full flex-col bg-muted">
      <header className="flex items-center justify-between border-b bg-background p-2.5">
        <Button size="sm" variant="ghost">
          <MoreHorizontalIcon />
        </Button>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1.5 bg-background">
            <PhoneCallIcon className="size-3" />
            {sourceLabel}
          </Badge>
        </div>
        {!!conversation && (
          <ConversationStatusButton
            onClick={handleToggleStatus}
            status={conversation?.status}
            disabled={isUpdatingStatus}
          />
        )}
      </header>
      <AIConversation className="max-h-[calc(100vh-180px)]">
        <AIConversationContent>
          <InfiniteScrollTrigger
            canLoadMore={canLoadMore}
            isLoadingMore={isLoadingMore}
            onLoadMore={handleLoadMore}
            ref={topElementRef}
          />
          {toUIMessages(messages.results ?? []).map((message, index, allMessages) => {
            if (message.text === "__ESCALATION_MARKER__") {
              return (
                <div key={message.id} className="flex flex-col items-center gap-2 py-3">
                  <Badge variant="outline" className="gap-1.5 bg-background">
                    <UserIcon className="size-3" />
                    This conversation has been escalated to you
                  </Badge>
                  <Badge className="gap-1.5 border-transparent bg-amber-500 text-white">
                    <UserIcon className="size-3" />
                    Awaiting your response
                  </Badge>
                </div>
              );
            }

            if (!message.text && message.role === "assistant") {
              const prevMessage = index > 0 ? allMessages[index - 1] : null;
              const prevAssistantHasContent =
                prevMessage?.role === "assistant" && !!prevMessage?.text;
              if (index !== allMessages.length - 1 || prevAssistantHasContent) {
                return null;
              }
            }

            return (
              <Fragment key={message.id}>
                <AIMessage from={message.role === "user" ? "assistant" : "user"}>
                  <AIMessageContent>
                    {message.text ? (
                      <AIResponse>{message.text}</AIResponse>
                    ) : (
                      <AIThinkingIndicator />
                    )}
                  </AIMessageContent>
                  {message.role === "user" && (
                    <DicebearAvatar
                      seed={conversation?.contactSessionId ?? ""}
                      size={32}
                      style={avatarStyle}
                    />
                  )}
                </AIMessage>
              </Fragment>
            );
          })}
          {conversation?.status === "resolved" && (
            <div className="flex flex-col items-center gap-2 py-3">
              <Badge className="gap-1.5 border-transparent bg-green-500 text-white">
                <CheckCircleIcon className="size-3" />
                This conversation has been resolved
              </Badge>
            </div>
          )}
        </AIConversationContent>
        <AIConversationScrollButton />
      </AIConversation>
      <div className="p-2">
        <div className="rounded-lg border bg-background p-3 text-center text-muted-foreground text-sm">
          Voice call transcripts are read-only. Use the call outcome or
          follow-up workflow to continue with this customer.
        </div>
      </div>
    </div>
  );
};

export const ConversationIdViewLoading = () => {
  return (
    <div className="flex h-full flex-col bg-muted">
      <header className="flex items-center justify-between border-b bg-background p-2.5">
        <Button disabled size="sm" variant="ghost">
          <MoreHorizontalIcon />
        </Button>
      </header>
      <AIConversation className="max-h-[calc(100vh-180px)]">
        <AIConversationContent>
          {Array.from({ length: 8 }, (_, index) => {
            const isUser = index % 2 === 0;
            const widths = ["w-48", "w-60", "w-72"];
            const width = widths[index % widths.length];

            return (
              <div
                className={cn(
                  "group flex w-full items-end justify-end gap-2 py-2 [&>div]:max-w-[80%]",
                  isUser ? "is-user" : "is-assistant flex-row-reverse",
                )}
                key={index}
              >
                <Skeleton
                  className={`h-6 ${width} animate-pulse rounded-lg bg-neutral-300`}
                />
                <Skeleton className="size-8 animate-pulse rounded-full bg-neutral-300" />
              </div>
            );
          })}
        </AIConversationContent>
      </AIConversation>
      <div className="p-2">
        <div className="rounded-lg border bg-background p-3 text-center text-muted-foreground text-sm">
          Loading voice transcript...
        </div>
      </div>
    </div>
  );
};
