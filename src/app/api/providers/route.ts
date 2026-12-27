import { NextResponse } from "next/server";
import {
  fetchConfiguredGeminiModels,
  getProviderEnvStatus,
  testProviderConnection,
} from "@/lib/llm-providers";
import { readSessionCredentials } from "@/lib/session-credentials";
import type { ProviderId } from "@/types/platform";

export async function GET() {
  const sessionCreds = await readSessionCredentials();
  const statusMap = getProviderEnvStatus(sessionCreds);
  const geminiModels = statusMap.gemini?.configured
    ? await fetchConfiguredGeminiModels(sessionCreds)
    : undefined;

  const envConfigured: Record<string, boolean> = {};
  const sources: Record<string, string | null> = {};
  for (const [id, info] of Object.entries(statusMap)) {
    envConfigured[id] = info.configured;
    sources[id] = info.source;
  }

  return NextResponse.json({ envConfigured, sources, geminiModels });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      providerId?: ProviderId;
      model?: string;
    };
    if (!body?.providerId) {
      return NextResponse.json(
        { error: "providerId is required" },
        { status: 400 }
      );
    }

    const sessionCreds = await readSessionCredentials();
    const result = await testProviderConnection(
      body.providerId,
      body.model,
      sessionCreds
    );
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to test provider";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
