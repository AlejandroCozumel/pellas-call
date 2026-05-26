import { Badge } from "@workspace/ui/components/badge";
import {
  CalendarCheckIcon,
  KeyRoundIcon,
  PhoneCallIcon,
  RouteIcon,
  WrenchIcon,
} from "lucide-react";

const flowSteps = [
  "Call the customer before the maintenance due date.",
  "Confirm the customer, vehicle, due date, and service reason.",
  "Offer available appointment slots from the calendar tools.",
  "Book the selected slot or mark the job for follow-up.",
];

const toolDefinitions = [
  {
    name: "get_available_slots",
    path: "/api/outreach/slots",
    body:
      '{ "type": "object", "properties": { "callJobId": { "type": "string" } }, "required": ["callJobId"] }',
    purpose: "Read available appointment slots before offering dates to the customer.",
  },
  {
    name: "book_appointment",
    path: "/api/outreach/appointments",
    body:
      '{ "type": "object", "properties": { "callJobId": { "type": "string" }, "slotStartIso": { "type": "string" }, "slotEndIso": { "type": "string" }, "workshopId": { "type": "string" } }, "required": ["callJobId", "slotStartIso", "slotEndIso"] }',
    purpose: "Reserve the selected slot after the customer confirms.",
  },
];

export const OutreachAgentView = () => {
  return (
    <div className="min-h-screen bg-muted p-6">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Badge variant="outline">Voice flow</Badge>
              <Badge variant="secondary">Maintenance appointments</Badge>
              <Badge variant="outline">Twilio required</Badge>
            </div>
            <h1 className="text-2xl font-semibold md:text-4xl">
              Maintenance Appointment Voice Flow
            </h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              This app is focused on outbound voice calls where the goal is to
              schedule a workshop appointment.
            </p>
          </div>
        </div>

        <section className="rounded-lg border bg-background">
          <div className="border-b px-6 py-4">
            <div className="flex items-center gap-2">
              <RouteIcon className="size-4" />
              <h2 className="font-medium">Flow Steps</h2>
            </div>
            <p className="mt-1 text-muted-foreground text-sm">
              The Vapi assistant should follow this appointment-booking path
              during outreach calls.
            </p>
          </div>
          <div className="grid gap-3 p-6 md:grid-cols-2">
            {flowSteps.map((step, index) => (
              <div key={step} className="rounded-lg border p-4">
                <div className="mb-3 flex size-8 items-center justify-center rounded-md bg-primary/10 text-primary">
                  {index + 1}
                </div>
                <p className="text-sm leading-relaxed">{step}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border bg-background p-6">
            <div className="flex items-center gap-2">
              <PhoneCallIcon className="size-4" />
              <h2 className="font-medium">Outbound Number</h2>
            </div>
            <p className="mt-3 text-muted-foreground text-sm leading-relaxed">
              This voice flow must use a Twilio phone number imported into Vapi.
              Dispatch is blocked when the configured Vapi phone number belongs
              to Vapi instead of Twilio.
            </p>
          </div>
          <div className="rounded-lg border bg-background p-6">
            <div className="flex items-center gap-2">
              <CalendarCheckIcon className="size-4" />
              <h2 className="font-medium">Booking Tools</h2>
            </div>
            <p className="mt-3 text-muted-foreground text-sm leading-relaxed">
              The call flow uses the outreach slot and appointment endpoints to
              read availability and reserve the selected workshop appointment.
            </p>
          </div>
        </section>

        <section className="rounded-lg border bg-background">
          <div className="border-b px-6 py-4">
            <div className="flex items-center gap-2">
              <WrenchIcon className="size-4" />
              <h2 className="font-medium">Vapi Tool Setup</h2>
            </div>
            <p className="mt-1 text-muted-foreground text-sm">
              Add these server tools to the Vapi assistant used by this voice
              flow. Use `x-outreach-secret` with `OUTREACH_BOOKING_SECRET`.
            </p>
          </div>
          <div className="grid gap-4 p-6 lg:grid-cols-2">
            {toolDefinitions.map((tool) => (
              <div key={tool.name} className="rounded-lg border p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-medium">{tool.name}</h3>
                  <Badge variant="outline">POST</Badge>
                </div>
                <p className="mt-2 text-muted-foreground text-sm leading-relaxed">
                  {tool.purpose}
                </p>
                <div className="mt-4 space-y-2">
                  <div>
                    <p className="text-muted-foreground text-xs">URL</p>
                    <pre className="mt-1 overflow-x-auto rounded-md bg-muted p-3 text-xs">
                      {`{APP_URL}${tool.path}`}
                    </pre>
                  </div>
                  <div>
                    <p className="text-muted-foreground text-xs">Function parameters</p>
                    <pre className="mt-1 overflow-x-auto rounded-md bg-muted p-3 text-xs">
                      {tool.body}
                    </pre>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t p-6">
            <div className="flex items-start gap-3 rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-4">
              <KeyRoundIcon className="mt-0.5 size-4 shrink-0 text-yellow-700 dark:text-yellow-400" />
              <p className="text-sm leading-relaxed text-yellow-800 dark:text-yellow-300">
                In production, `OUTREACH_BOOKING_SECRET` is required. Configure
                the same value in Vapi as the `x-outreach-secret` header for
                both tools.
              </p>
            </div>
          </div>
        </section>

      </div>
    </div>
  );
};
