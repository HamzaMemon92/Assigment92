import { NextResponse } from "next/server";
import { invokeMcpTool, McpClientError } from "@/lib/mcp-client";
import {
  readSessionCredentials,
  resolveCredential,
} from "@/lib/session-credentials";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      endpoint?: string;
      transport?: "streamable-http" | "sse";
      isGenuineGitHub?: boolean;
      readOnly?: boolean;
      toolName?: string;
      arguments?: Record<string, unknown>;
    };

    if (!body?.endpoint || !body?.toolName) {
      return NextResponse.json(
        {
          ok: false,
          error: "endpoint and toolName are required.",
          code: "INVALID_INPUT",
        },
        { status: 400 }
      );
    }

    const sessionCreds = await readSessionCredentials();
    const resolved = resolveCredential("github_mcp", sessionCreds);

    const args =
      body.arguments &&
      typeof body.arguments === "object" &&
      !Array.isArray(body.arguments)
        ? body.arguments
        : {};

    const execution = await invokeMcpTool({
      endpoint: body.endpoint,
      transport: body.transport === "sse" ? "sse" : "streamable-http",
      token: body.isGenuineGitHub ? resolved.value : null,
      readOnly: body.readOnly !== false,
      isGenuineGitHub: Boolean(body.isGenuineGitHub),
      toolName: body.toolName,
      arguments: args,
    });

    return NextResponse.json({
      ok: !execution.isError,
      toolName: body.toolName,
      result: execution.result,
      latencyMs: execution.latencyMs,
    });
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
      err instanceof Error ? err.message : "Failed to invoke MCP tool.";
    return NextResponse.json(
      { ok: false, error: message, code: "MCP_CALL_ERROR" },
      { status: 500 }
    );
  }
}
