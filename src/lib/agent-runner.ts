import {
  isLiveProviderId,
  ProviderError,
  runProviderChat,
  streamProviderChat,
  type ChatMessageInput,
} from "@/lib/llm-providers";
import { invokeMcpTool } from "@/lib/mcp-client";
import {
  checkRateLimit,
  clampTokenBudgets,
  estimateTokenCount,
} from "@/lib/rate-limiter";
import {
  resolveCredential,
  type SessionCredentialsMap,
} from "@/lib/session-credentials";
import { executePlatformTool } from "@/lib/tools-engine";
import type {
  MCPToolSummary,
  PlatformTool,
  ProviderId,
} from "@/types/platform";

export interface AgentToolCallTrace {
  id: string;
  kind: "platform" | "mcp";
  toolName: string;
  arguments: Record<string, unknown>;
  ok: boolean;
  output?: unknown;
  error?: string;
  latencyMs: number;
}

export interface AgentRunRequest {
  agent: {
    id: string;
    name: string;
    instructions: string;
    providerId: ProviderId;
    model: string;
    enabled: boolean;
  };
  messages: ChatMessageInput[];
  assignedTools: PlatformTool[];
  mcpServer?: {
    endpoint: string;
    transport: "streamable-http" | "sse";
    isGenuineGitHub: boolean;
    readOnly: boolean;
    status: string;
  };
  assignedMcpTools: MCPToolSummary[];
  maxInputTokens?: number;
  maxOutputTokens?: number;
  maxRequestsPerMinute?: number;
  sessionId?: string;
  autoFallback?: boolean;
  ollamaModel?: string;
  sessionCreds?: SessionCredentialsMap;
}

export interface AgentRunResponse {
  reply: string;
  providerId: ProviderId;
  model: string;
  isSimulated: boolean;
  trace: AgentToolCallTrace[];
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  latencyMs: number;
  fallbackUsed?: {
    from: string;
    to: string;
    reason: string;
  };
}

interface PlannedToolCall {
  kind: "platform" | "mcp";
  name: string;
  arguments?: Record<string, unknown>;
}

/**
 * Repairs missing trailing '}' / ']' tokens commonly dropped by small local LLMs
 * (e.g. Qwen 1.5B emitting `{"tool_calls": [{...}]` missing the final `}`).
 */
function repairJsonBrackets(snippet: string): string {
  const stack: Array<"}" | "]"> = [];
  let inString = false;
  let escapeNext = false;

  for (let i = 0; i < snippet.length; i += 1) {
    const ch = snippet[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (ch === "\\" && inString) {
      escapeNext = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if (ch === "}" || ch === "]") {
      if (stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop();
      }
    }
  }

  let repaired = snippet;
  if (inString) repaired += '"';
  while (stack.length > 0) {
    repaired += stack.pop();
  }
  return repaired;
}

function extractMcpText(result: unknown): string | undefined {
  if (!result || typeof result !== "object") return undefined;
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content)) return undefined;
  const texts = content
    .map((item) =>
      item && typeof item === "object" && "text" in item
        ? String((item as { text: unknown }).text)
        : ""
    )
    .filter(Boolean);
  return texts.length > 0 ? texts.join("\n") : undefined;
}

function formatToolOutputForSynthesis(output: unknown): unknown {
  const mcpText = extractMcpText(output);
  if (mcpText !== undefined) {
    const trimmed = mcpText.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        const serialized = JSON.stringify(parsed);
        if (serialized.length <= 3500) return parsed;
      } catch {
        // Fall through to plain text truncation
      }
    }
    return trimmed.length > 3500 ? `${trimmed.slice(0, 3500)}...` : trimmed;
  }
  return output;
}

function summarizeMcpSchema(schema?: Record<string, unknown>): unknown {
  if (!schema || typeof schema !== "object") return {};
  const required = Array.isArray(schema.required)
    ? (schema.required as string[])
    : [];
  const props = schema.properties as
    | Record<string, { type?: string; description?: string }>
    | undefined;
  if (!props || typeof props !== "object") return {};

  const orderedKeys = [
    ...required.filter((k) => k in props),
    ...Object.keys(props).filter((k) => !required.includes(k)),
  ].slice(0, 6);

  const summaryProps: Record<string, string> = {};
  for (const key of orderedKeys) {
    const def = props[key];
    if (!def) continue;
    const desc = def.description
      ? def.description.replace(/\s+/g, " ").trim().slice(0, 90)
      : "";
    summaryProps[key] = desc ? `${def.type ?? "any"} - ${desc}` : (def.type ?? "any");
  }

  return {
    ...(required.length > 0 ? { required } : {}),
    properties: summaryProps,
  };
}

function parsePlannedToolCalls(
  raw: string,
  assignedTools: PlatformTool[],
  assignedMcpTools: MCPToolSummary[]
): PlannedToolCall[] {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf("{");
  const lastClose = Math.max(
    candidate.lastIndexOf("}"),
    candidate.lastIndexOf("]")
  );
  if (firstBrace === -1 || lastClose <= firstBrace) {
    return [];
  }

  const rawSlice = candidate.slice(firstBrace, lastClose + 1);
  const attempts = [rawSlice, repairJsonBrackets(rawSlice)];

  for (const jsonText of attempts) {
    try {
      const parsed = JSON.parse(jsonText) as unknown;
      if (!parsed || typeof parsed !== "object") continue;
      const toolCalls = (parsed as { tool_calls?: unknown }).tool_calls;
      if (!Array.isArray(toolCalls)) continue;

      const valid: PlannedToolCall[] = [];
      for (const item of toolCalls) {
        if (!item || typeof item !== "object") continue;
        const rec = item as {
          kind?: unknown;
          name?: unknown;
          arguments?: Record<string, unknown>;
        };
        if (typeof rec.name !== "string" || !rec.name.trim()) continue;
        const rawName = rec.name.trim();
        const normalizedMcpName = rawName.replace(/^mcp:/i, "");

        const matchedPlatform = assignedTools.find(
          (t) =>
            t.enabled &&
            (t.slug === rawName || t.name.toLowerCase() === rawName.toLowerCase())
        );
        const matchedMcp = assignedMcpTools.find(
          (m) => m.name === normalizedMcpName
        );

        let kind: "platform" | "mcp" | null =
          rec.kind === "platform" || rec.kind === "mcp" ? rec.kind : null;
        let toolName = rawName;

        // Reconcile mislabeled "kind" from smaller LLMs against actual assigned capabilities
        if (kind === "platform" && !matchedPlatform && matchedMcp) {
          kind = "mcp";
          toolName = matchedMcp.name;
        } else if (kind === "mcp" && !matchedMcp && matchedPlatform) {
          kind = "platform";
          toolName = matchedPlatform.slug;
        } else if (kind === "mcp" && matchedMcp) {
          toolName = matchedMcp.name;
        } else if (kind === "platform" && matchedPlatform) {
          toolName = matchedPlatform.slug;
        } else if (!kind) {
          if (matchedMcp) {
            kind = "mcp";
            toolName = matchedMcp.name;
          } else if (matchedPlatform) {
            kind = "platform";
            toolName = matchedPlatform.slug;
          }
        }
        if (!kind) continue;

        valid.push({
          kind,
          name: toolName,
          arguments:
            rec.arguments &&
            typeof rec.arguments === "object" &&
            !Array.isArray(rec.arguments)
              ? rec.arguments
              : {},
        });
      }

      if (valid.length > 0) {
        return valid.slice(0, 4);
      }
    } catch {
      // Try next repaired JSON candidate
    }
  }

  return [];
}

function parseGitHubTotalCount(result: unknown): number | null {
  const txt = extractMcpText(result);
  if (!txt) return null;
  try {
    const parsed = JSON.parse(txt) as { total_count?: unknown };
    return typeof parsed.total_count === "number" ? parsed.total_count : null;
  } catch {
    return null;
  }
}

/** Normalizes snake_case aliases and backfills explicit order/ticket IDs omitted by small models. */
function normalizePlatformToolArgs(
  slug: string,
  rawArgs: Record<string, unknown>,
  userMessage?: string
): Record<string, unknown> {
  const args: Record<string, unknown> = { ...rawArgs };
  if (slug === "order_status") {
    const aliasOrderId = args.order_id ?? args.order ?? args.id;
    if (!args.orderId && typeof aliasOrderId === "string" && aliasOrderId.trim()) {
      args.orderId = aliasOrderId.trim();
    }
    const aliasEmail = args.customer_email ?? args.email;
    if (!args.customerEmail && typeof aliasEmail === "string" && aliasEmail.trim()) {
      args.customerEmail = aliasEmail.trim();
    }
    if (!args.orderId && !args.customerEmail && userMessage) {
      const ordMatch = userMessage.match(/\bORD-\d+\b/i);
      if (ordMatch) args.orderId = ordMatch[0].toUpperCase();
    }
  } else if (slug === "ticket_lookup") {
    const aliasTicketId = args.ticket_id ?? args.ticket ?? args.id;
    if (!args.ticketId && typeof aliasTicketId === "string" && aliasTicketId.trim()) {
      args.ticketId = aliasTicketId.trim();
    }
    if (!args.ticketId && !args.priority && !args.status && userMessage) {
      const tktMatch = userMessage.match(/\bTKT-\d+\b/i);
      if (tktMatch) args.ticketId = tktMatch[0].toUpperCase();
    }
  } else if (slug === "datetime_sla") {
    if (args.businessDays === undefined && args.business_days !== undefined) {
      args.businessDays = args.business_days;
    }
    if (!args.timezone && typeof (args.time_zone ?? args.tz) === "string") {
      args.timezone = args.time_zone ?? args.tz;
    }
    const hasExplicitDateInQuery =
      Boolean(userMessage) &&
      /\b20\d{2}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/i.test(userMessage ?? "");
    if (!hasExplicitDateInQuery) {
      args.date = "now";
    }
  }
  return args;
}

async function executeAuthorizedCall(
  call: PlannedToolCall,
  assignedTools: PlatformTool[],
  assignedMcpTools: MCPToolSummary[],
  mcpServer: AgentRunRequest["mcpServer"],
  sessionCreds: SessionCredentialsMap,
  stepIndex: number,
  userMessage?: string
): Promise<AgentToolCallTrace> {
  const rawArgs =
    call.arguments &&
    typeof call.arguments === "object" &&
    !Array.isArray(call.arguments)
      ? call.arguments
      : {};

  if (call.kind === "platform") {
    const tool = assignedTools.find(
      (t) => t.enabled && t.slug === call.name
    );
    if (!tool) {
      return {
        id: `trace-${stepIndex}`,
        kind: "platform",
        toolName: call.name,
        arguments: rawArgs,
        ok: false,
        error: `Tool "${call.name}" is not assigned or is disabled on this agent.`,
        latencyMs: 0,
      };
    }

    const args = normalizePlatformToolArgs(tool.slug, rawArgs, userMessage);
    const res = await executePlatformTool(tool.slug, args, tool.config);
    return {
      id: `trace-${stepIndex}`,
      kind: "platform",
      toolName: tool.name,
      arguments: args,
      ok: res.ok,
      output: res.output,
      error: res.error,
      latencyMs: res.latencyMs,
    };
  }

  const args = rawArgs;

  // MCP tool execution
  const mcpTool = assignedMcpTools.find((t) => t.name === call.name);
  if (!mcpTool) {
    return {
      id: `trace-${stepIndex}`,
      kind: "mcp",
      toolName: call.name,
      arguments: args,
      ok: false,
      error: `MCP tool "${call.name}" is not assigned to this agent.`,
      latencyMs: 0,
    };
  }

  if (!mcpServer || mcpServer.status !== "connected") {
    return {
      id: `trace-${stepIndex}`,
      kind: "mcp",
      toolName: call.name,
      arguments: args,
      ok: false,
      error: "MCP Server is disconnected. Connect it in MCP Servers first.",
      latencyMs: 0,
    };
  }

  try {
    const resolved = mcpServer.isGenuineGitHub
      ? resolveCredential("github_mcp", sessionCreds)
      : { value: null, source: null };

    let mcpArgs: Record<string, unknown> = { ...args };
    if (
      (call.name === "search_repositories" || call.name === "search_issues") &&
      typeof mcpArgs.query !== "string" &&
      typeof mcpArgs.q === "string"
    ) {
      mcpArgs.query = mcpArgs.q;
      delete mcpArgs.q;
    }

    let res = await invokeMcpTool({
      endpoint: mcpServer.endpoint,
      transport: mcpServer.transport,
      token: resolved.value,
      readOnly: mcpServer.readOnly,
      isGenuineGitHub: mcpServer.isGenuineGitHub,
      toolName: call.name,
      arguments: mcpArgs,
    });
    let totalLatencyMs = res.latencyMs;

    // If bare GitHub username search returns 0 repos, retry once with explicit `user:<handle>` qualifier
    if (
      mcpServer.isGenuineGitHub &&
      call.name === "search_repositories" &&
      !res.isError &&
      parseGitHubTotalCount(res.result) === 0 &&
      typeof mcpArgs.query === "string"
    ) {
      const cleanQuery = mcpArgs.query.trim().replace(/^["']|["']$/g, "");
      if (
        cleanQuery.length > 0 &&
        !/[\s:/]/.test(cleanQuery) &&
        /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(cleanQuery)
      ) {
        const retryArgs = { ...mcpArgs, query: `user:${cleanQuery}` };
        const retryRes = await invokeMcpTool({
          endpoint: mcpServer.endpoint,
          transport: mcpServer.transport,
          token: resolved.value,
          readOnly: mcpServer.readOnly,
          isGenuineGitHub: mcpServer.isGenuineGitHub,
          toolName: call.name,
          arguments: retryArgs,
        });
        totalLatencyMs += retryRes.latencyMs;
        if (!retryRes.isError && (parseGitHubTotalCount(retryRes.result) ?? 0) > 0) {
          res = retryRes;
          mcpArgs = retryArgs;
        }
      }
    }

    return {
      id: `trace-${stepIndex}`,
      kind: "mcp",
      toolName: call.name,
      arguments: mcpArgs,
      ok: !res.isError,
      output: res.result,
      error: res.isError ? extractMcpText(res.result) || "MCP tool returned an error." : undefined,
      latencyMs: totalLatencyMs,
    };
  } catch (err) {
    return {
      id: `trace-${stepIndex}`,
      kind: "mcp",
      toolName: call.name,
      arguments: args,
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to execute MCP tool.",
      latencyMs: 0,
    };
  }
}

function buildDemoToolPlan(
  userMessage: string,
  assignedTools: PlatformTool[],
  assignedMcpTools: MCPToolSummary[]
): PlannedToolCall[] {
  const lower = userMessage.toLowerCase();
  const plan: PlannedToolCall[] = [];

  const hasTool = (slug: string) =>
    assignedTools.some((t) => t.enabled && t.slug === slug);
  const hasMcp = (name: string) =>
    assignedMcpTools.some((t) => t.name === name);

  // 1. Order Status Lookup
  const orderMatch = userMessage.match(/\bORD-\d+\b/i);
  if (
    hasTool("order_status") &&
    (orderMatch || /\border|shipment|tracking|delivery\b/i.test(lower))
  ) {
    plan.push({
      kind: "platform",
      name: "order_status",
      arguments: { orderId: orderMatch ? orderMatch[0].toUpperCase() : "ORD-1089" },
    });
  }

  // 2. Support Ticket Lookup
  const ticketMatch = userMessage.match(/\bTKT-\d+\b/i);
  if (
    hasTool("ticket_lookup") &&
    (ticketMatch || /\bticket|support|triage|priority\b/i.test(lower))
  ) {
    plan.push({
      kind: "platform",
      name: "ticket_lookup",
      arguments: ticketMatch
        ? { ticketId: ticketMatch[0].toUpperCase() }
        : /\bhigh\b/i.test(lower)
          ? { priority: "high" }
          : { status: "open" },
    });
  }

  // 3. Calculator (explicit math expression or GST calculation)
  if (hasTool("calculator")) {
    const parsedTax = extractExplicitTaxAndAmount(userMessage);
    const exprMatch = sanitizeForAmountExtraction(userMessage).match(
      /(?:\(?\s*\d+(?:\.\d+)?\s*[+\-*/%]\s*\d+(?:\.\d+)?(?:\s*[+\-*/%]\s*\d+(?:\.\d+)?)*\s*\)?)/
    );

    if (parsedTax?.baseAmount) {
      plan.push({
        kind: "platform",
        name: "calculator",
        arguments: {
          expression: `${parsedTax.baseAmount} + (${parsedTax.baseAmount} * (${parsedTax.rate} / 100))`,
        },
      });
    } else if (exprMatch) {
      plan.push({
        kind: "platform",
        name: "calculator",
        arguments: { expression: exprMatch[0] },
      });
    }
  }

  // 4. Date, Timezone & SLA Calculator
  if (
    hasTool("datetime_sla") &&
    /\bsla|deadline|timezone|time\s*zone|business\s*days?\b/i.test(lower)
  ) {
    const daysMatch = userMessage.match(/(\d+)\s*business\s*days?/i);
    const tz = /\bdubai|asia\/dubai\b/i.test(lower)
      ? "Asia/Dubai"
      : "Asia/Kolkata";
    plan.push({
      kind: "platform",
      name: "datetime_sla",
      arguments: {
        date: "now",
        timezone: tz,
        businessDays: daysMatch ? Number(daysMatch[1]) : 3,
      },
    });
  }

  // 5. Log Extractor
  if (
    hasTool("log_extractor") &&
    (/\b(?:error|warn|crit|http\s*[45]\d{2}|ah\d+|log)\b/i.test(lower) ||
      /\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(userMessage))
  ) {
    plan.push({
      kind: "platform",
      name: "log_extractor",
      arguments: { logText: userMessage },
    });
  }

  // 6. JSON Validator
  if (hasTool("json_validator") && /\{[\s\S]*\}/.test(userMessage)) {
    const jsonSnippet = userMessage.match(/\{[\s\S]*\}/)?.[0] ?? "{}";
    plan.push({
      kind: "platform",
      name: "json_validator",
      arguments: { jsonString: jsonSnippet },
    });
  }

  // 7. Live Web Knowledge Search
  if (
    hasTool("web_search") &&
    /\b(?:search|lookup|look up|wikipedia|who is|what is|tell me about)\b/i.test(
      lower
    ) &&
    !/\bgithub|repo|repository|issues?\b/i.test(lower)
  ) {
    const cleaned = userMessage
      .replace(/\b(?:search|lookup|look up|on the web|for|about|please|tell me)\b/gi, "")
      .trim();
    plan.push({
      kind: "platform",
      name: "web_search",
      arguments: { query: cleaned || userMessage.slice(0, 80) },
    });
  }

  // 8. GitHub MCP Tools
  const ownerRepoMatch = userMessage.match(
    /\b([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)\b/
  );
  if (
    hasMcp("get_me") &&
    /\b(?:get_me|my github|my profile|who am i|username|github account|my repos)\b/i.test(
      lower
    )
  ) {
    plan.push({
      kind: "mcp",
      name: "get_me",
      arguments: {},
    });
  }

  if (
    hasMcp("search_repositories") &&
    /\b(?:repo|repos|repository|repositories|github projects)\b/i.test(lower)
  ) {
    const forUserMatch = userMessage.match(
      /\b(?:for|user|owner|by)\s+([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?)\b/i
    );
    const queryArg = ownerRepoMatch
      ? `${ownerRepoMatch[1]}/${ownerRepoMatch[2]}`
      : forUserMatch
        ? `user:${forUserMatch[1]}`
        : "stars:>50000";
    plan.push({
      kind: "mcp",
      name: "search_repositories",
      arguments: { query: queryArg },
    });
  }

  if (
    hasMcp("get_file_contents") &&
    ownerRepoMatch &&
    /\b(?:readme|file|contents|code)\b/i.test(lower)
  ) {
    plan.push({
      kind: "mcp",
      name: "get_file_contents",
      arguments: {
        owner: ownerRepoMatch[1],
        repo: ownerRepoMatch[2],
        path: "README.md",
      },
    });
  }

  if (
    hasMcp("list_issues") &&
    ownerRepoMatch &&
    /\bissues?\b/i.test(lower)
  ) {
    plan.push({
      kind: "mcp",
      name: "list_issues",
      arguments: {
        owner: ownerRepoMatch[1],
        repo: ownerRepoMatch[2],
      },
    });
  }

  return plan.slice(0, 4);
}

function formatDemoSummary(
  agentName: string,
  userMessage: string,
  trace: AgentToolCallTrace[],
  assignedTools: PlatformTool[],
  assignedMcpTools: MCPToolSummary[]
): string {
  if (trace.length === 0) {
    const toolNames = [
      ...assignedTools.filter((t) => t.enabled).map((t) => t.name),
      ...assignedMcpTools.map((m) => `MCP:${m.name}`),
    ];
    return `[Agent Demo Runtime · ${agentName}]\n\nI received your message: "${userMessage.slice(0, 120)}".\n\nAssigned capabilities (${toolNames.length}): ${
      toolNames.length > 0 ? toolNames.join(", ") : "None attached yet"
    }.\n\nTip: Try referencing a specific task matching my assigned tools (for example an order ID like ORD-1089, ticket TKT-501, a math/GST calculation, SLA timezone, log text, or a connected GitHub MCP query).`;
  }

  const lines = trace.map((t, i) => {
    if (!t.ok) {
      return `${i + 1}. [${t.kind.toUpperCase()}] ${t.toolName} failed: ${t.error ?? "Unknown error"}`;
    }
    const serialized = JSON.stringify(t.output, null, 2);
    const preview =
      serialized.length > 480 ? `${serialized.slice(0, 480)}\n...` : serialized;
    return `${i + 1}. [${t.kind.toUpperCase()}] ${t.toolName} (${t.latencyMs}ms):\n${preview}`;
  });

  return `[Agent Demo Runtime · ${agentName}]\n\nExecuted ${trace.length} tool step(s) for your request:\n\n${lines.join("\n\n")}\n\n(Note: Tool steps above executed against real platform/MCP logic; final text synthesis ran in simulated Demo Mode.)`;
}

function buildToolPlannerPrompt(
  agentInstructions: string,
  assignedTools: PlatformTool[],
  assignedMcpTools: MCPToolSummary[]
): string {
  const platformCatalog = assignedTools
    .filter((t) => t.enabled)
    .map((t) => ({
      kind: "platform",
      name: t.slug,
      description: t.description,
      schema: t.inputSchemaHint ?? "object",
    }));

  const mcpCatalog = assignedMcpTools.map((t) => ({
    kind: "mcp",
    name: t.name,
    description: (t.description ?? "GitHub MCP capability").slice(0, 140),
    schema: summarizeMcpSchema(t.inputSchema),
  }));

  return `${agentInstructions}

You are running inside an agent orchestrator (current UTC time: ${new Date().toISOString()}) with access ONLY to these tools:
${JSON.stringify([...platformCatalog, ...mcpCatalog], null, 2)}

Instructions for tool usage:
- Carefully read EVERY clause of the user's message. If the request asks for multiple actions (for example checking an order/ticket/profile AND calculating GST/math/SLA or searching repositories), you MUST include a separate call for EVERY requested action in "tool_calls" (do not stop after the first tool).
- For "datetime_sla", always use {"date": "now"} unless the user explicitly gives a specific calendar date.
- Strictly use "kind": "platform" for platform tools and "kind": "mcp" for MCP tools (for example {"kind": "mcp", "name": "get_me", "arguments": {}}).
- For GitHub "search_repositories" / "search_issues", use GitHub search qualifiers in "query" when looking up a username/org (for example {"query": "user:<username>"} instead of a bare username) and match exact parameter names from "schema".
- Respond ONLY with strictly valid JSON with balanced braces matching:
  {"tool_calls": [{"kind": "platform" | "mcp", "name": "<exact_name>", "arguments": {...}}]}
- Example multi-tool JSON when two actions are requested:
  {"tool_calls": [{"kind": "platform", "name": "<tool_a>", "arguments": {...}}, {"kind": "platform", "name": "<tool_b>", "arguments": {...}}]}
- Do NOT invent tool names that are not listed above.
- If no tool is needed, answer the user directly in plain text.`;
}

export interface AgentRunCallbacks {
  onStatus?: (stage: string, message: string) => void;
  onPlan?: (calls: Array<{ kind: "platform" | "mcp"; name: string }>) => void;
  onToolStart?: (
    stepIndex: number,
    kind: "platform" | "mcp",
    toolName: string
  ) => void;
  onToolDone?: (traceStep: AgentToolCallTrace) => void;
  onFallback?: (info: { from: string; to: string; reason: string }) => void;
  onDelta?: (chunk: string) => void;
}

/**
 * Strips order/ticket IDs, dates, and duration units (e.g. "3 business days")
 * so tax/pricing extraction never mistakes an SLA day count for a billing amount.
 */
function sanitizeForAmountExtraction(userMessage: string): string {
  return userMessage
    .replace(/\b(?:ORD|TKT)-\d+\b/gi, "")
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, "")
    .replace(
      /\b\d+(?:\.\d+)?\s*(?:business\s*)?(?:days?|hrs?|hours?|mins?|minutes?|weeks?|months?)\b/gi,
      ""
    );
}

function extractExplicitTaxAndAmount(userMessage: string): {
  rate: string;
  baseAmount?: string;
} | null {
  const sanitized = sanitizeForAmountExtraction(userMessage);
  const rateMatch = sanitized.match(
    /\b(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:gst|tax|vat)\b/i
  );
  if (!rateMatch) return null;

  const pairMatch = sanitized.match(
    /\b(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:gst|tax|vat)\b[^\d\n.;?!]{1,28}(\d+(?:,\d{3})*(?:\.\d+)?)\b|\b(\d+(?:,\d{3})*(?:\.\d+)?)\b[^\d\n.;?!]{1,28}\b(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:gst|tax|vat)\b/i
  );
  const rate = (pairMatch?.[1] || pairMatch?.[4] || rateMatch[1]).replace(
    /,/g,
    ""
  );
  const rawBase = pairMatch?.[2] || pairMatch?.[3];
  const cleanBase = rawBase ? rawBase.replace(/,/g, "") : undefined;
  return {
    rate,
    baseAmount:
      cleanBase && Number.isFinite(Number(cleanBase)) && Number(cleanBase) > 0
        ? cleanBase
        : undefined,
  };
}

/**
 * If order_status returned a single numeric order total and the user asked for a
 * GST/tax percentage without repeating the base amount (or the planner failed/guessed
 * a wrong base), chain the assigned calculator tool with the verified order amount.
 */
async function maybeChainOrderGstCalculator(
  userMessage: string,
  trace: AgentToolCallTrace[],
  req: AgentRunRequest,
  sessionCreds: SessionCredentialsMap,
  callbacks?: AgentRunCallbacks
): Promise<void> {
  const parsedTax = extractExplicitTaxAndAmount(userMessage);
  const calculatorTool = req.assignedTools.find(
    (t) => t.enabled && t.slug === "calculator"
  );
  if (!parsedTax || !calculatorTool) {
    return;
  }

  const orderStep = trace.find(
    (t) =>
      t.ok &&
      t.output &&
      typeof t.output === "object" &&
      "orders" in (t.output as Record<string, unknown>)
  );
  const ordersList = (
    orderStep?.output as
      | { orders?: Array<{ orderId?: string; amountValue?: number }> }
      | undefined
  )?.orders;
  const requestedOrd = userMessage.match(/\bORD-\d+\b/i)?.[0]?.toUpperCase();
  const matchedOrder = Array.isArray(ordersList)
    ? ordersList.length === 1
      ? ordersList[0]
      : requestedOrd
        ? ordersList.find((o) => o.orderId?.toUpperCase() === requestedOrd)
        : undefined
    : undefined;
  const baseAmount =
    typeof matchedOrder?.amountValue === "number"
      ? matchedOrder.amountValue
      : null;

  if (baseAmount === null) return;

  const existingCalcIdx = trace.findIndex(
    (t) => t.toolName === calculatorTool.name || t.toolName === "calculator"
  );
  if (existingCalcIdx !== -1) {
    const existingCalc = trace[existingCalcIdx];
    const expr = String(existingCalc.arguments?.expression ?? "");
    const usedVerifiedOrderBase = expr.includes(String(baseAmount));
    if (
      existingCalc.ok &&
      (usedVerifiedOrderBase || Boolean(parsedTax.baseAmount))
    ) {
      return;
    }
    // Drop invalid or mis-planned pre-lookup calculator step (e.g. "3 * 1.18") before chaining
    trace.splice(existingCalcIdx, 1);
  }

  const calcCall: PlannedToolCall = {
    kind: "platform",
    name: "calculator",
    arguments: {
      expression: `${baseAmount} + (${baseAmount} * (${parsedTax.rate} / 100))`,
    },
  };
  const stepIdx = trace.length + 1;
  callbacks?.onStatus?.(
    "executing_tool",
    `Running Tool: calculator (${stepIdx}/${stepIdx})...`
  );
  callbacks?.onToolStart?.(stepIdx, "platform", "calculator");
  const calcStep = await executeAuthorizedCall(
    calcCall,
    req.assignedTools,
    req.assignedMcpTools,
    req.mcpServer,
    sessionCreds,
    stepIdx
  );
  trace.push(calcStep);
  callbacks?.onToolDone?.(calcStep);
}

export async function runAgentTurn(
  req: AgentRunRequest,
  callbacks?: AgentRunCallbacks
): Promise<AgentRunResponse> {
  const startedAt = Date.now();

  if (!req.agent.enabled) {
    throw new ProviderError(
      `Agent "${req.agent.name}" is currently paused. Enable it to test.`,
      400,
      "AGENT_DISABLED"
    );
  }

  const rateKey = `agent:${req.sessionId || "default"}`;
  const rateCheck = checkRateLimit(rateKey, req.maxRequestsPerMinute ?? 60);
  if (!rateCheck.allowed) {
    throw new ProviderError(
      `Rate limit exceeded (${rateCheck.limit} req/min). Retry in ${rateCheck.retryAfterSeconds}s.`,
      429,
      "RATE_LIMIT_EXCEEDED"
    );
  }

  const { maxInputTokens, maxOutputTokens } = clampTokenBudgets({
    maxInputTokens: req.maxInputTokens,
    maxOutputTokens: req.maxOutputTokens,
  });

  const cleanMessages = req.messages
    .filter((m) => typeof m.content === "string" && m.content.trim().length > 0)
    .slice(-14);
  if (cleanMessages.length === 0) {
    throw new ProviderError(
      "At least one user message is required.",
      400,
      "EMPTY_MESSAGES"
    );
  }

  const lastUserMessage =
    [...cleanMessages].reverse().find((m) => m.role === "user")?.content ?? "";

  const estimatedInput = estimateTokenCount(
    `${req.agent.instructions}\n${cleanMessages.map((m) => m.content).join("\n")}`
  );
  if (estimatedInput > maxInputTokens) {
    throw new ProviderError(
      `Conversation exceeds Max Input Token Budget (${estimatedInput} > ${maxInputTokens} tokens).`,
      400,
      "INPUT_TOKEN_LIMIT"
    );
  }

  const sessionCreds = req.sessionCreds ?? {};
  const hasAnyTools =
    req.assignedTools.some((t) => t.enabled) || req.assignedMcpTools.length > 0;

  const isSimulatedProvider = !isLiveProviderId(req.agent.providerId);

  // Simulated / Demo Mode Agent Execution
  if (isSimulatedProvider) {
    const plan = buildDemoToolPlan(
      lastUserMessage,
      req.assignedTools,
      req.assignedMcpTools
    );
    if (plan.length > 0) {
      callbacks?.onStatus?.(
        "planning",
        `Queued ${plan.length} simulated tool step(s)...`
      );
      callbacks?.onPlan?.(plan.map((c) => ({ kind: c.kind, name: c.name })));
    } else {
      callbacks?.onStatus?.(
        "synthesizing",
        `Generating simulated response (${req.agent.model})...`
      );
    }

    const trace: AgentToolCallTrace[] = [];
    for (let i = 0; i < plan.length; i += 1) {
      callbacks?.onToolStart?.(i + 1, plan[i].kind, plan[i].name);
      const step = await executeAuthorizedCall(
        plan[i],
        req.assignedTools,
        req.assignedMcpTools,
        req.mcpServer,
        sessionCreds,
        i + 1
      );
      trace.push(step);
      callbacks?.onToolDone?.(step);
    }

    await maybeChainOrderGstCalculator(
      lastUserMessage,
      trace,
      req,
      sessionCreds,
      callbacks
    );

    if (plan.length > 0) {
      callbacks?.onStatus?.(
        "synthesizing",
        `Formatting simulated summary (${req.agent.model})...`
      );
    }

    const reply = formatDemoSummary(
      req.agent.name,
      lastUserMessage,
      trace,
      req.assignedTools,
      req.assignedMcpTools
    );
    if (callbacks?.onDelta) {
      const words = reply.split(/(?<=\s+)/);
      for (let i = 0; i < words.length; i += 4) {
        callbacks.onDelta(words.slice(i, i + 4).join(""));
        await new Promise((r) => setTimeout(r, 10));
      }
    }
    const outputTokens = estimateTokenCount(reply);

    return {
      reply,
      providerId: req.agent.providerId,
      model: req.agent.model,
      isSimulated: true,
      trace,
      usage: {
        inputTokens: estimatedInput,
        outputTokens,
        totalTokens: estimatedInput + outputTokens,
      },
      latencyMs: Date.now() - startedAt,
    };
  }

  let hasEmittedDelta = false;
  const emitDelta = (chunk: string) => {
    hasEmittedDelta = true;
    callbacks?.onDelta?.(chunk);
  };

  // Live LLM Agent Orchestration (with optional Auto-Fallback)
  const runWithLiveProvider = async (
    providerId: ProviderId,
    model: string
  ): Promise<AgentRunResponse> => {
    const trace: AgentToolCallTrace[] = [];

    if (!hasAnyTools) {
      callbacks?.onStatus?.(
        "streaming",
        `Streaming from ${providerId}/${model}...`
      );
      const direct = callbacks?.onDelta
        ? await streamProviderChat(
            {
              providerId,
              model,
              messages: cleanMessages,
              systemPrompt: req.agent.instructions,
              maxOutputTokens,
              temperature: 0.4,
              sessionCreds,
            },
            emitDelta
          )
        : await runProviderChat({
            providerId,
            model,
            messages: cleanMessages,
            systemPrompt: req.agent.instructions,
            maxOutputTokens,
            temperature: 0.4,
            sessionCreds,
          });
      return {
        reply: direct.reply,
        providerId,
        model: direct.model,
        isSimulated: direct.isSimulated,
        trace: [],
        usage: direct.usage,
        latencyMs: Date.now() - startedAt,
      };
    }

    // Step 1: Tool Planning Call
    callbacks?.onStatus?.(
      "planning",
      `Planning tools with ${providerId}/${model}...`
    );
    const plannerPrompt = buildToolPlannerPrompt(
      req.agent.instructions,
      req.assignedTools,
      req.assignedMcpTools
    );

    const planCompletion = await runProviderChat({
      providerId,
      model,
      messages: cleanMessages,
      systemPrompt: plannerPrompt,
      maxOutputTokens: Math.min(maxOutputTokens, 700),
      temperature: 0,
      sessionCreds,
    });

    const effectiveModel = planCompletion.model || model;
    let plannedCalls = parsePlannedToolCalls(
      planCompletion.reply,
      req.assignedTools,
      req.assignedMcpTools
    );
    // Supplement smaller models when explicitly requested tools (e.g. ORD-1089 or 30% GST on 200000)
    // were missed or completely omitted by the planner
    const heuristicExtras = buildDemoToolPlan(
      lastUserMessage,
      req.assignedTools,
      req.assignedMcpTools
    ).filter(
      (candidate) =>
        candidate.name !== "web_search" &&
        !plannedCalls.some((p) => p.name === candidate.name)
    );
    if (heuristicExtras.length > 0) {
      plannedCalls = [...plannedCalls, ...heuristicExtras].slice(0, 4);
    }
    const pendingTax = extractExplicitTaxAndAmount(lastUserMessage);
    if (
      pendingTax &&
      !pendingTax.baseAmount &&
      plannedCalls.some((c) => c.name === "order_status")
    ) {
      // Defer GST calculation until order_status resolves the verified base amount
      plannedCalls = plannedCalls.filter((c) => c.name !== "calculator");
    }
    if (plannedCalls.length === 0) {
      if (/"tool_calls"\s*:/.test(planCompletion.reply)) {
        callbacks?.onStatus?.(
          "streaming",
          `Streaming direct answer (${effectiveModel})...`
        );
        const directFallback = callbacks?.onDelta
          ? await streamProviderChat(
              {
                providerId,
                model: effectiveModel,
                messages: cleanMessages,
                systemPrompt: req.agent.instructions,
                maxOutputTokens,
                temperature: 0.4,
                sessionCreds,
              },
              emitDelta
            )
          : await runProviderChat({
              providerId,
              model: effectiveModel,
              messages: cleanMessages,
              systemPrompt: req.agent.instructions,
              maxOutputTokens,
              temperature: 0.4,
              sessionCreds,
            });
        return {
          reply: directFallback.reply,
          providerId,
          model: directFallback.model,
          isSimulated: directFallback.isSimulated,
          trace: [],
          usage: {
            inputTokens:
              planCompletion.usage.inputTokens +
              directFallback.usage.inputTokens,
            outputTokens:
              planCompletion.usage.outputTokens +
              directFallback.usage.outputTokens,
            totalTokens:
              planCompletion.usage.totalTokens +
              directFallback.usage.totalTokens,
          },
          latencyMs: Date.now() - startedAt,
        };
      }
      if (callbacks?.onDelta) {
        emitDelta(planCompletion.reply);
      }
      return {
        reply: planCompletion.reply,
        providerId,
        model: effectiveModel,
        isSimulated: planCompletion.isSimulated,
        trace: [],
        usage: planCompletion.usage,
        latencyMs: Date.now() - startedAt,
      };
    }

    callbacks?.onPlan?.(
      plannedCalls.map((c) => ({ kind: c.kind, name: c.name }))
    );

    for (let i = 0; i < plannedCalls.length; i += 1) {
      const current = plannedCalls[i];
      const prefix = current.kind === "mcp" ? "Live MCP" : "Tool";
      callbacks?.onStatus?.(
        "executing_tool",
        `Running ${prefix}: ${current.name} (${i + 1}/${plannedCalls.length})...`
      );
      callbacks?.onToolStart?.(i + 1, current.kind, current.name);

      const step = await executeAuthorizedCall(
        current,
        req.assignedTools,
        req.assignedMcpTools,
        req.mcpServer,
        sessionCreds,
        i + 1,
        lastUserMessage
      );
      trace.push(step);
      callbacks?.onToolDone?.(step);
    }

    await maybeChainOrderGstCalculator(
      lastUserMessage,
      trace,
      req,
      sessionCreds,
      callbacks
    );

    // Step 2: Final Synthesis with Real Tool Results
    callbacks?.onStatus?.(
      "synthesizing",
      `Streaming answer from ${effectiveModel}...`
    );
    const toolObservations = JSON.stringify(
      trace.map((t) => ({
        kind: t.kind,
        toolName: t.toolName,
        ok: t.ok,
        output: formatToolOutputForSynthesis(t.output),
        error: t.error,
      })),
      null,
      2
    );

    const executedNames = trace.map((t) => t.toolName).join(", ");
    const synthesisInstruction =
      trace.length > 1
        ? `Using ALL ${trace.length} tool results above (${executedNames}), write a complete, structured final answer using concise bullet points. Include key fields returned by EVERY executed tool (for example: order status/carrier/route/ETA, exact math/GST breakdown, GitHub profile/repos, or ticket/SLA details) — do not skip any tool's findings. Write plain readable currency and math text (for example ₹8,950 + 18% GST = ₹10,561.00); never output LaTeX syntax such as $...$ or \\times.`
        : "Using the tool result above, write a clear, complete final answer with all key facts returned by the tool (never omit status, carrier, route, tracking, or exact figures). Write plain readable text; never output LaTeX syntax.";

    const synthesisMessages: ChatMessageInput[] = [
      ...cleanMessages,
      {
        role: "assistant",
        content: `Tool execution results:\n${toolObservations}`,
      },
      {
        role: "user",
        content: synthesisInstruction,
      },
    ];

    const finalCompletion = callbacks?.onDelta
      ? await streamProviderChat(
          {
            providerId,
            model: effectiveModel,
            messages: synthesisMessages,
            systemPrompt: req.agent.instructions,
            maxOutputTokens,
            temperature: 0.25,
            sessionCreds,
          },
          emitDelta
        )
      : await runProviderChat({
          providerId,
          model: effectiveModel,
          messages: synthesisMessages,
          systemPrompt: req.agent.instructions,
          maxOutputTokens,
          temperature: 0.25,
          sessionCreds,
        });

    return {
      reply: finalCompletion.reply,
      providerId,
      model: finalCompletion.model,
      isSimulated: finalCompletion.isSimulated,
      trace,
      usage: {
        inputTokens:
          planCompletion.usage.inputTokens + finalCompletion.usage.inputTokens,
        outputTokens:
          planCompletion.usage.outputTokens +
          finalCompletion.usage.outputTokens,
        totalTokens:
          planCompletion.usage.totalTokens + finalCompletion.usage.totalTokens,
      },
      latencyMs: Date.now() - startedAt,
    };
  };

  try {
    return await runWithLiveProvider(req.agent.providerId, req.agent.model);
  } catch (err) {
    const canFallback =
      !hasEmittedDelta &&
      req.autoFallback &&
      err instanceof ProviderError &&
      (err.code === "QUOTA_EXCEEDED" ||
        err.code === "UPSTREAM_ERROR" ||
        err.code === "MISSING_API_KEY");

    if (!canFallback) {
      throw err;
    }

    console.warn(
      `[agent-runner] Auto-fallback from ${req.agent.providerId}/${req.agent.model} (${err.code}): ${err.message}`
    );

    const ollamaCred = resolveCredential("ollama", sessionCreds);
    if (req.agent.providerId !== "ollama" && ollamaCred.value) {
      const targetOllama = req.ollamaModel || "qwen2.5:1.5b";
      const fbNotice = {
        from: `${req.agent.providerId}/${req.agent.model}`,
        to: `ollama/${targetOllama}`,
        reason: err.message,
      };
      callbacks?.onFallback?.(fbNotice);
      callbacks?.onStatus?.(
        "fallback",
        `Primary unavailable — failing over to ollama/${targetOllama}...`
      );
      try {
        const res = await runWithLiveProvider("ollama", targetOllama);
        return {
          ...res,
          fallbackUsed: {
            from: fbNotice.from,
            to: `ollama/${res.model}`,
            reason: err.message,
          },
        };
      } catch {
        // Continue to Demo Mode fallback
      }
    }

    const demoFb = {
      from: `${req.agent.providerId}/${req.agent.model}`,
      to: "demo/demo-assistant-v1",
      reason: err.message,
    };
    callbacks?.onFallback?.(demoFb);
    callbacks?.onStatus?.(
      "fallback",
      "Failing over to Demo Mode (Simulated)..."
    );

    const plan = buildDemoToolPlan(
      lastUserMessage,
      req.assignedTools,
      req.assignedMcpTools
    );
    const trace: AgentToolCallTrace[] = [];
    for (let i = 0; i < plan.length; i += 1) {
      callbacks?.onToolStart?.(i + 1, plan[i].kind, plan[i].name);
      const step = await executeAuthorizedCall(
        plan[i],
        req.assignedTools,
        req.assignedMcpTools,
        req.mcpServer,
        sessionCreds,
        i + 1
      );
      trace.push(step);
      callbacks?.onToolDone?.(step);
    }

    await maybeChainOrderGstCalculator(
      lastUserMessage,
      trace,
      req,
      sessionCreds,
      callbacks
    );

    const reply = formatDemoSummary(
      req.agent.name,
      lastUserMessage,
      trace,
      req.assignedTools,
      req.assignedMcpTools
    );
    if (callbacks?.onDelta) {
      const words = reply.split(/(?<=\s+)/);
      for (let i = 0; i < words.length; i += 4) {
        emitDelta(words.slice(i, i + 4).join(""));
        await new Promise((r) => setTimeout(r, 10));
      }
    }
    const outputTokens = estimateTokenCount(reply);

    return {
      reply,
      providerId: "demo",
      model: "demo-assistant-v1",
      isSimulated: true,
      trace,
      usage: {
        inputTokens: estimatedInput,
        outputTokens,
        totalTokens: estimatedInput + outputTokens,
      },
      latencyMs: Date.now() - startedAt,
      fallbackUsed: demoFb,
    };
  }
}
