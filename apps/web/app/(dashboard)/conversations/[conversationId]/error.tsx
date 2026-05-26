"use client";

import Link from "next/link";
import { Button } from "@workspace/ui/components/button";

type ConversationErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function ConversationError({
  error,
  reset,
}: ConversationErrorProps) {
  const message = error.message || "";
  const isMissingConversation =
    message.includes("ArgumentValidationError") ||
    message.includes('v.id("conversations")') ||
    message.includes("Conversation not found") ||
    message.includes("NOT_FOUND");

  return (
    <div className="flex h-full items-center justify-center bg-muted p-6">
      <div className="w-full max-w-md space-y-4 rounded-xl border bg-background p-6 text-center">
        <h2 className="font-semibold text-lg">
          {isMissingConversation ? "Conversation not found" : "Unable to load conversation"}
        </h2>
        <p className="text-muted-foreground text-sm">
          {isMissingConversation
            ? "This conversation link is invalid or no longer exists."
            : "An unexpected error happened while loading this conversation."}
        </p>
        <div className="flex items-center justify-center gap-2">
          <Button asChild variant="outline">
            <Link href="/conversations">Back to conversations</Link>
          </Button>
          {!isMissingConversation && <Button onClick={reset}>Try again</Button>}
        </div>
      </div>
    </div>
  );
}
