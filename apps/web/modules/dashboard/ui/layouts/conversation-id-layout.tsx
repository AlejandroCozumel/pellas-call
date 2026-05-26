import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@workspace/ui/components/resizable";
import { ContactPanel } from "../components/contact-panel";

export const ConversationIdLayour = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  return (
    <>
      <div className="flex h-full flex-1 flex-col lg:hidden">{children}</div>

      <ResizablePanelGroup
        className="hidden h-full flex-1 lg:flex"
        orientation="horizontal"
      >
        <ResizablePanel className="h-full" defaultSize="60%">
          <div className="flex h-full flex-1 flex-col">{children}</div>
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel defaultSize="40%" maxSize="40%" minSize="20%">
          <ContactPanel/>
        </ResizablePanel>
      </ResizablePanelGroup>
    </>
  );
};
