import { NextResponse } from "next/server";
import { connectAndDiscoverMcp, McpClientError } from "@/lib/mcp-client";
import {
  readSessionCredentials,
  readSessionRole,
  resolveCredential,
  SESSION_CRED_COOKIE,
} from "@/lib/session-credentials";

export async function POST(request: Request) {
  try {
    const sessionRole = await readSessionRole();
    if (sessionRole && sessionRole.role === "Viewer") {
      return NextResponse.json(
        {
          ok: false,
          error: "Viewer role is read-only and cannot initiate MCP connections.",
          code: "FORBIDDEN",
        },
        { status: 403 }
      );
    }

    const body = (await request.json()) as {
      endpoint?: string;
      transport?: "streamable-http" | "sse";
      isGenuineGitHub?: boolean;
      readOnly?: boolean;
      token?: string;
    };

    if (!body?.endpoint || typeof body.endpoint !== "string") {
      return NextResponse.json(
        { ok: false, error: "MCP endpoint URL is required.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const sessionCreds = await readSessionCredentials();
    const providedToken =
      typeof body.token === "string" && body.token.trim().length > 0
        ? body.token.trim()
        : null;

    if (providedToken && sessionRole && sessionRole.role !== "Platform Admin") {
      return NextResponse.json(
        {
          ok: false,
          error: "Platform Admin role required to save GitHub PAT credentials.",
          code: "FORBIDDEN",
        },
        { status: 403 }
      );
    }

    const resolved = providedToken
      ? { value: providedToken, source: "session" as const }
      : resolveCredential("github_mcp", sessionCreds);

    const discovery = await connectAndDiscoverMcp({
      endpoint: body.endpoint,
      transport: body.transport === "sse" ? "sse" : "streamable-http",
      token: body.isGenuineGitHub ? resolved.value : providedToken,
      readOnly: body.readOnly !== false,
      isGenuineGitHub: Boolean(body.isGenuineGitHub),
    });

    const response = NextResponse.json({
      ok: true,
      serverInfo: discovery.serverInfo,
      capabilities: discovery.capabilities,
      discoveredTools: discovery.tools,
      latencyMs: discovery.latencyMs,
      source: body.isGenuineGitHub ? resolved.source : "none",
    });

    // Save verified GitHub PAT strictly in HttpOnly cookie (never localStorage)
    if (body.isGenuineGitHub && providedToken) {
      const updated = {
        ...sessionCreds,
        github_mcp: providedToken,
      };
      response.cookies.set(SESSION_CRED_COOKIE, JSON.stringify(updated), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24,
      });
    }

    return response;
  } catch (err) {
    if (err instanceof McpClientError) {
      return NextResponse.json(
        {
          ok: false,
          error: err.message,
          code: err.code,
          hint: err.hint,
        },
        { status: err.status }
      );
    }
    const message =
      err instanceof Error ? err.message : "Failed to connect to MCP server.";
    return NextResponse.json(
      { ok: false, error: message, code: "MCP_ERROR" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const sessionRole = await readSessionRole();
    if (sessionRole && sessionRole.role !== "Platform Admin") {
      return NextResponse.json(
        {
          ok: false,
          error: "Platform Admin role required to disconnect MCP servers.",
          code: "FORBIDDEN",
        },
        { status: 403 }
      );
    }
    const sessionCreds = await readSessionCredentials();
    const updated = { ...sessionCreds };
    delete updated.github_mcp;

    const response = NextResponse.json({ ok: true, disconnected: true });
    response.cookies.set(SESSION_CRED_COOKIE, JSON.stringify(updated), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Object.keys(updated).length === 0 ? 0 : 60 * 60 * 24,
    });
    return response;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to clear MCP session token." },
      { status: 500 }
    );
  }
}
