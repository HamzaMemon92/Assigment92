import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { MCPToolSummary } from "@/types/platform";

export class McpClientError extends Error {
  status: number;
  code: string;
  hint?: string;

  constructor(
    message: string,
    status = 500,
    code = "MCP_ERROR",
    hint?: string
  ) {
    super(message);
    this.name = "McpClientError";
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^0\.0\.0\.0$/,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc/i,
  /^\[?fd/i,
  /\.local$/i,
  /\.internal$/i,
];

/**
 * Validates user-supplied MCP endpoints against SSRF rules.
 * Requires HTTPS and rejects private/loopback/link-local targets.
 */
export function validateMcpEndpoint(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new McpClientError(
      "MCP endpoint must be a valid URL.",
      400,
      "INVALID_URL"
    );
  }

  if (parsed.protocol !== "https:") {
    throw new McpClientError(
      "MCP endpoint must use HTTPS for secure transport.",
      400,
      "INSECURE_PROTOCOL",
      "Use an https:// MCP endpoint such as https://api.githubcopilot.com/mcp/."
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (PRIVATE_IP_PATTERNS.some((pattern) => pattern.test(host))) {
    throw new McpClientError(
      `Blocked private or loopback MCP host (${host}).`,
      400,
      "ENDPOINT_BLOCKED",
      "Enter a public HTTPS MCP server endpoint."
    );
  }

  return parsed;
}

function buildTransport(
  url: URL,
  transportType: "streamable-http" | "sse",
  headers: Record<string, string>
) {
  if (transportType === "sse") {
    return new SSEClientTransport(url, {
      requestInit: { headers },
    });
  }
  return new StreamableHTTPClientTransport(url, {
    requestInit: { headers },
  });
}

function buildAuthHeaders(params: {
  token?: string | null;
  readOnly?: boolean;
  isGenuineGitHub?: boolean;
}): Record<string, string> {
  const headers: Record<string, string> = {};
  if (params.token) {
    headers.Authorization = `Bearer ${params.token}`;
  }
  if (params.isGenuineGitHub && params.readOnly !== false) {
    headers["X-MCP-Readonly"] = "true";
  }
  return headers;
}

function normalizeMcpError(err: unknown, isGenuineGitHub?: boolean): McpClientError {
  if (err instanceof McpClientError) return err;

  const rawMsg =
    err instanceof Error ? err.message : "Failed to connect to MCP server.";
  const lower = rawMsg.toLowerCase();

  if (lower.includes("401") || lower.includes("unauthorized")) {
    return new McpClientError(
      "Authentication failed (HTTP 401 Unauthorized).",
      401,
      "UNAUTHORIZED",
      isGenuineGitHub
        ? "Ensure your GitHub Personal Access Token is valid and active."
        : "Check the bearer token configured for this MCP server."
    );
  }

  if (lower.includes("403") || lower.includes("forbidden")) {
    return new McpClientError(
      "Access forbidden by MCP server (HTTP 403).",
      403,
      "FORBIDDEN",
      isGenuineGitHub
        ? "Verify your GitHub PAT has permission for the requested repositories/scopes."
        : "Verify server permissions."
    );
  }

  if (lower.includes("timeout") || lower.includes("aborted")) {
    return new McpClientError(
      "MCP connection timed out while waiting for handshake.",
      504,
      "TIMEOUT",
      "Confirm the endpoint is reachable over HTTPS and supports Streamable HTTP."
    );
  }

  return new McpClientError(rawMsg, 502, "CONNECTION_FAILED");
}

export async function connectAndDiscoverMcp(params: {
  endpoint: string;
  transport: "streamable-http" | "sse";
  token?: string | null;
  readOnly?: boolean;
  isGenuineGitHub?: boolean;
}): Promise<{
  serverInfo: { name?: string; version?: string };
  capabilities: Record<string, unknown>;
  tools: MCPToolSummary[];
  latencyMs: number;
}> {
  const url = validateMcpEndpoint(params.endpoint);
  if (params.isGenuineGitHub && !params.token) {
    throw new McpClientError(
      "GitHub MCP Server requires a GitHub Personal Access Token.",
      400,
      "MISSING_TOKEN",
      "Paste a read-only GitHub PAT in the panel below or set GITHUB_MCP_TOKEN in server environment variables."
    );
  }

  const startedAt = Date.now();
  const headers = buildAuthHeaders(params);
  const client = new Client(
    { name: "aether-ai-platform", version: "1.0.0" },
    { capabilities: {} }
  );

  const transport = buildTransport(url, params.transport, headers);

  try {
    await Promise.race([
      client.connect(transport),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new McpClientError("MCP handshake timed out.", 504, "TIMEOUT")),
          15_000
        )
      ),
    ]);

    const serverVersion = client.getServerVersion();
    const serverCaps = client.getServerCapabilities() ?? {};
    const listed = await client.listTools();

    const tools: MCPToolSummary[] = (listed.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema:
        t.inputSchema && typeof t.inputSchema === "object"
          ? (t.inputSchema as Record<string, unknown>)
          : undefined,
    }));

    return {
      serverInfo: {
        name: serverVersion?.name,
        version: serverVersion?.version,
      },
      capabilities: serverCaps as Record<string, unknown>,
      tools,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    throw normalizeMcpError(err, params.isGenuineGitHub);
  } finally {
    await client.close().catch(() => {});
  }
}

export async function invokeMcpTool(params: {
  endpoint: string;
  transport: "streamable-http" | "sse";
  token?: string | null;
  readOnly?: boolean;
  isGenuineGitHub?: boolean;
  toolName: string;
  arguments: Record<string, unknown>;
}): Promise<{
  result: unknown;
  isError: boolean;
  latencyMs: number;
}> {
  const url = validateMcpEndpoint(params.endpoint);
  if (params.isGenuineGitHub && !params.token) {
    throw new McpClientError(
      "GitHub MCP token is missing. Reconnect GitHub MCP first.",
      400,
      "MISSING_TOKEN"
    );
  }

  const startedAt = Date.now();
  const headers = buildAuthHeaders(params);
  const client = new Client(
    { name: "aether-ai-platform", version: "1.0.0" },
    { capabilities: {} }
  );

  const transport = buildTransport(url, params.transport, headers);

  try {
    await client.connect(transport);
    const response = await client.callTool({
      name: params.toolName,
      arguments: params.arguments,
    });

    return {
      result: response,
      isError: Boolean(response.isError),
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    throw normalizeMcpError(err, params.isGenuineGitHub);
  } finally {
    await client.close().catch(() => {});
  }
}
