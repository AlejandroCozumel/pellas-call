import { api } from "@workspace/backend/_generated/api";
import type { Id } from "@workspace/backend/_generated/dataModel";
import { ConvexHttpClient } from "convex/browser";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const getConvexClient = () => {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL || process.env.CONVEX_URL;

  if (!url) {
    throw new Error("Convex URL is not configured for outreach appointments.");
  }

  return new ConvexHttpClient(url);
};

const isSecretRequired = () =>
  process.env.NODE_ENV === "production" ||
  process.env.REQUIRE_OUTREACH_SECRETS === "true";

const getRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;

const getString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value : undefined;

const getVariableValues = (body: Record<string, unknown>) => {
  const message = getRecord(body.message);
  const call = getRecord(message?.call) ?? getRecord(body.call);
  const assistantOverrides =
    getRecord(call?.assistantOverrides) ?? getRecord(message?.assistantOverrides);

  return (
    getRecord(assistantOverrides?.variableValues) ??
    getRecord(call?.variableValues) ??
    getRecord(body.variableValues)
  );
};

const getCallJobId = (
  body: Record<string, unknown>,
  parameters?: Record<string, unknown> | null,
) =>
  getString(parameters?.callJobId) ??
  getString(body.callJobId) ??
  getString(getVariableValues(body)?.callJobId);

const getProviderCallId = (body: Record<string, unknown>) => {
  const message = getRecord(body.message);
  const call = getRecord(message?.call) ?? getRecord(body.call);

  return (
    getString(body.providerCallId) ??
    getString(body.callId) ??
    getString(message?.callId) ??
    getString(call?.id)
  );
};

const getToolCalls = (body: Record<string, unknown>) => {
  const message = getRecord(body.message);
  if (!message || message.type !== "tool-calls") return null;

  const directCalls = Array.isArray(message.toolCallList)
    ? message.toolCallList
    : [];
  const wrappedCalls = Array.isArray(message.toolWithToolCallList)
    ? message.toolWithToolCallList
        .map((entry) => getRecord(entry)?.toolCall)
        .filter(Boolean)
    : [];

  return [...directCalls, ...wrappedCalls]
    .map((entry) => {
      const record = getRecord(entry);
      if (!record) return null;
      const fn = getRecord(record.function);
      const parameters =
        getRecord(record.arguments) ??
        getRecord(record.parameters) ??
        getRecord(fn?.parameters);
      return {
        id: getString(record.id),
        name: getString(record.name) ?? getString(fn?.name),
        parameters,
      };
    })
    .filter((entry): entry is {
      id: string;
      name: string | undefined;
      parameters: Record<string, unknown> | null;
    } => Boolean(entry?.id));
};

export async function POST(request: NextRequest) {
  const configuredSecret = process.env.OUTREACH_BOOKING_SECRET;
  const providedSecret =
    request.headers.get("x-outreach-secret") ||
    request.headers.get("x-webhook-secret");

  if (configuredSecret && providedSecret !== configuredSecret) {
    return NextResponse.json(
      { ok: false, error: "Invalid outreach secret." },
      { status: 401 },
    );
  }

  if (isSecretRequired() && !configuredSecret) {
    return NextResponse.json(
      { ok: false, error: "OUTREACH_BOOKING_SECRET is required." },
      { status: 500 },
    );
  }

  const body = (await request.json()) as Record<string, unknown>;
  const toolCalls = getToolCalls(body);
  const client = getConvexClient();

  if (toolCalls) {
    const results = await Promise.all(
      toolCalls.map(async (toolCall) => {
        const callJobId = getCallJobId(body, toolCall.parameters);
        const providerCallId = getProviderCallId(body);
        const slotStartIso = getString(toolCall.parameters?.slotStartIso);
        const slotEndIso = getString(toolCall.parameters?.slotEndIso);
        const workshopId = getString(toolCall.parameters?.workshopId);

        if ((!callJobId && !providerCallId) || !slotStartIso || !slotEndIso) {
          return {
            toolCallId: toolCall.id,
            result: {
              error:
                "callJobId or providerCallId, slotStartIso, and slotEndIso are required.",
            },
          };
        }

        const result = await client.action(api.public.outreachCalendar.bookSlot, {
          callJobId: callJobId as Id<"callJobs"> | undefined,
          providerCallId,
          slotStartIso,
          slotEndIso,
          workshopId,
          secret: configuredSecret,
        });

        return {
          toolCallId: toolCall.id,
          result,
        };
      }),
    );

    return NextResponse.json({ results });
  }

  const callJobId = getCallJobId(body);
  const providerCallId = getProviderCallId(body);
  const slotStartIso = getString(body.slotStartIso);
  const slotEndIso = getString(body.slotEndIso);
  const workshopId = getString(body.workshopId);

  if ((!callJobId && !providerCallId) || !slotStartIso || !slotEndIso) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "callJobId or providerCallId, slotStartIso, and slotEndIso are required.",
      },
      { status: 400 },
    );
  }

  const result = await client.action(api.public.outreachCalendar.bookSlot, {
    callJobId: callJobId as Id<"callJobs"> | undefined,
    providerCallId,
    slotStartIso,
    slotEndIso,
    workshopId,
    secret: configuredSecret,
  });

  return NextResponse.json({ ok: true, ...result });
}
