import { ConversationIdVIew } from "@/modules/dashboard/ui/views/conversation-id-view";
import React from "react";

const page = async ({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) => {
  const { conversationId } = await params;
  return <ConversationIdVIew conversationId={conversationId} />;
};

export default page;
