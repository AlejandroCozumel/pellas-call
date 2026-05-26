import { api } from "@workspace/backend/_generated/api";
import { ConvexHttpClient } from "convex/browser";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const getConvexClient = () => {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL || process.env.CONVEX_URL;

  if (!url) {
    throw new Error("Convex URL is not configured for the Vapi webhook.");
  }

  return new ConvexHttpClient(url);
};

const isSecretRequired = () =>
  process.env.NODE_ENV === "production" ||
  process.env.REQUIRE_OUTREACH_SECRETS === "true";

export async function POST(request: NextRequest) {
  const configuredSecret = process.env.VAPI_WEBHOOK_SECRET;
  const providedSecret =
    request.headers.get("x-vapi-secret") ||
    request.headers.get("x-webhook-secret");

  if (isSecretRequired() && !configuredSecret) {
    return NextResponse.json(
      { ok: false, error: "VAPI_WEBHOOK_SECRET is required." },
      { status: 500 },
    );
  }

  if (configuredSecret && providedSecret !== configuredSecret) {
    return NextResponse.json(
      { ok: false, error: "Invalid webhook secret." },
      { status: 401 },
    );
  }

  const rawBody = await request.text();
  const providerCallId = request.headers.get("x-call-id") ?? undefined;
  const client = getConvexClient();
  const result = (await client.action(api.public.vapiWebhook.receive, {
    rawBody,
    providerCallId,
    secret: configuredSecret,
  })) as {
    handled: boolean;
    status: number;
    error?: string;
  };

  if (result.status !== 200) {
    return NextResponse.json(
      { ok: false, error: result.error || "Vapi webhook rejected." },
      { status: result.status },
    );
  }

  return NextResponse.json({ ok: true, handled: result.handled });
}
