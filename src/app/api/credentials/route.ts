import { NextResponse } from "next/server";
import { testProviderConnection } from "@/lib/llm-providers";
import {
  readSessionCredentials,
  readSessionRole,
  SESSION_CRED_COOKIE,
  type CredentialProviderId,
} from "@/lib/session-credentials";

const ALLOWED_PROVIDERS = new Set<CredentialProviderId>([
  "gemini",
  "cerebras",
  "openrouter",
  "mistral",
  "openai",
  "ollama",
]);

function isCredentialProviderId(val: unknown): val is CredentialProviderId {
  return (
    typeof val === "string" &&
    ALLOWED_PROVIDERS.has(val as CredentialProviderId)
  );
}

export async function POST(request: Request) {
  try {
    const sessionRole = await readSessionRole();
    if (sessionRole && sessionRole.role !== "Platform Admin") {
      return NextResponse.json(
        {
          ok: false,
          message: `Platform Admin role required to configure provider credentials (current role: ${sessionRole.role}).`,
        },
        { status: 403 }
      );
    }
    const body = (await request.json()) as {
      providerId?: unknown;
      credential?: unknown;
      model?: string;
    };

    if (!isCredentialProviderId(body?.providerId)) {
      return NextResponse.json(
        { ok: false, message: "Unsupported credential provider." },
        { status: 400 }
      );
    }

    const credential =
      typeof body.credential === "string" ? body.credential.trim() : "";
    if (!credential) {
      return NextResponse.json(
        { ok: false, message: "Please enter a valid API key or endpoint URL." },
        { status: 400 }
      );
    }

    const currentCreds = await readSessionCredentials();
    const verification = await testProviderConnection(
      body.providerId,
      body.model,
      currentCreds,
      credential
    );

    if (!verification.ok) {
      return NextResponse.json(
        {
          ok: false,
          latencyMs: verification.latencyMs,
          message: verification.message,
        },
        { status: 400 }
      );
    }

    const updated = {
      ...currentCreds,
      [body.providerId]: credential,
    };

    const response = NextResponse.json({
      ok: true,
      providerId: body.providerId,
      source: "session",
      latencyMs: verification.latencyMs,
      availableModels: verification.availableModels,
      message: verification.message,
    });

    response.cookies.set(SESSION_CRED_COOKIE, JSON.stringify(updated), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24, // 24 hours session cookie
    });

    return response;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to verify credential.";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const sessionRole = await readSessionRole();
    if (sessionRole && sessionRole.role !== "Platform Admin") {
      return NextResponse.json(
        {
          ok: false,
          message: `Platform Admin role required to clear provider credentials (current role: ${sessionRole.role}).`,
        },
        { status: 403 }
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      providerId?: unknown;
    };

    const currentCreds = await readSessionCredentials();

    if (isCredentialProviderId(body?.providerId)) {
      const updated = { ...currentCreds };
      delete updated[body.providerId];
      const response = NextResponse.json({ ok: true, cleared: body.providerId });
      response.cookies.set(SESSION_CRED_COOKIE, JSON.stringify(updated), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: Object.keys(updated).length === 0 ? 0 : 60 * 60 * 24,
      });
      return response;
    }

    const response = NextResponse.json({ ok: true, cleared: "all" });
    response.cookies.delete(SESSION_CRED_COOKIE);
    return response;
  } catch {
    return NextResponse.json(
      { ok: false, message: "Failed to clear session credential." },
      { status: 500 }
    );
  }
}
