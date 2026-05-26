"use client";

import { api } from "@workspace/backend/_generated/api";
import { Id } from "@workspace/backend/_generated/dataModel";
import { Button } from "@workspace/ui/components/button";
import { Badge } from "@workspace/ui/components/badge";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui/components/accordion";
import { DicebearAvatar } from "@workspace/ui/components/dicebear-avatar";
import { useQuery } from "convex/react";
import { useAvatarStyle } from "@/modules/settings/hooks/use-avatar-style";
import { MailIcon, PhoneCallIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

type InfoItem = {
  label: string;
  value: string;
};

export const ContactPanel = () => {
  const params = useParams();
  const conversationId = params.conversationId as Id<"conversations"> | null;

  const contactSession = useQuery(
    api.private.contactSessions.getOneByConversationId,
    conversationId ? { conversationId } : "skip",
  );
  const conversation = useQuery(
    api.private.conversations.getOne,
    conversationId ? { conversationId } : "skip",
  );

  const avatarStyle = useAvatarStyle();

  if (contactSession === undefined || contactSession === null) {
    return null;
  }

  const contactItems: InfoItem[] = [
    { label: "Name", value: contactSession.name || "Unknown" },
    { label: "Channel", value: "Voice Call" },
    ...(contactSession.phoneNumber
      ? [{ label: "Phone", value: contactSession.phoneNumber }]
      : []),
    ...(conversation?.externalThreadId
      ? [{ label: "Provider Call ID", value: conversation.externalThreadId }]
      : []),
    ...(contactSession.email ? [{ label: "Email", value: contactSession.email }] : []),
  ];

  const primaryContactMethod =
    contactSession.phoneNumber || contactSession.email || "Voice call contact";

  return (
    <div className="flex h-full w-full flex-col bg-background text-foreground">
      <div className="flex flex-col gap-y-4 p-4">
        <div className="flex items-center gap-x-2">
          <DicebearAvatar
            seed={contactSession._id}
            size={42}
            style={avatarStyle}
          />
          <div className="flex min-w-0 flex-col">
            <div className="flex min-w-0 items-center gap-x-2">
              <h4 className="line-clamp-1">{contactSession.name}</h4>
              <Badge variant="outline" className="gap-1 bg-background text-[10px]">
                <PhoneCallIcon className="size-3" />
                Voice Call
              </Badge>
            </div>
            <p className="line-clamp-1 text-muted-foreground text-sm">
              {primaryContactMethod}
            </p>
          </div>
        </div>
        {contactSession.email ? (
          <Button asChild className="w-full size-lg">
            <Link href={`mailto:${contactSession.email}`}>
              <MailIcon />
              <span>Send Email</span>
            </Link>
          </Button>
        ) : null}
      </div>
      <div>
        <Accordion
          className="w-full rounded-none border-y"
          collapsible
          type="single"
          defaultValue="contact-info"
        >
          <AccordionItem
            className="rounded-none outline-none has-focus-visible:z-10 has-focus-visible:border-ring has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
            value="contact-info"
          >
            <AccordionTrigger className="flex w-full flex-1 items-start justify-between gap-4 rounded-none bg-accent px-5 py-4 text-left font-medium outline-none transition-all hover:no-underline disabled:pointer-events-none disabled:opacity-50">
              <div className="flex items-center gap-4">
                <PhoneCallIcon className="size-4 shrink-0" />
                <span>Voice Call Contact</span>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-5 py-4">
              <div className="space-y-2 text-sm">
                {contactItems.map((item) => (
                  <div
                    className="flex justify-between gap-4"
                    key={item.label}
                  >
                    <span className="text-muted-foreground">{item.label}:</span>
                    <span className="break-all text-right">{item.value}</span>
                  </div>
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </div>
  );
};
