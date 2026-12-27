"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  Boxes,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Lock,
  Play,
  Plus,
  PlugZap,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Unplug,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { usePlatform } from "@/context/platform-context";
import { getRoleCapabilities } from "@/lib/auth-accounts";
import type { MCPServerConfig, MCPToolSummary } from "@/types/platform";

function buildArgsTemplate(tool: MCPToolSummary): string {
  const schema = tool.inputSchema;
  if (!schema || typeof schema !== "object") return "{}";
  const props = schema.properties as
    | Record<string, { type?: string; description?: string }>
    | undefined;
  const required = Array.isArray(schema.required)
    ? (schema.required as string[])
    : [];

  if (!props || typeof props !== "object") return "{}";

  const sample: Record<string, unknown> = {};
  const keys = Object.keys(props);
  const chosen = required.length > 0 ? required : keys.slice(0, 3);

  for (const key of chosen) {
    const def = props[key];
    if (!def) continue;
    if (def.type === "number" || def.type === "integer") sample[key] = 1;
    else if (def.type === "boolean") sample[key] = true;
    else if (def.type === "array") sample[key] = [];
    else if (def.type === "object") sample[key] = {};
    else sample[key] = "";
  }

  return JSON.stringify(sample, null, 2);
}

let customServerSeq = 0;
function createCustomServerId(): string {
  customServerSeq += 1;
  return `mcp-custom-${Date.now().toString(36)}-${customServerSeq}`;
}

export default function McpServersPage() {
  const { state, setState, addActivity } = usePlatform();
  const [selectedId, setSelectedId] = useState<string>(
    state.mcpServers[0]?.id ?? "mcp-github-official"
  );
  const [tokenSource, setTokenSource] = useState<"session" | "env" | null>(
    null
  );
  const [tokenConfigured, setTokenConfigured] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [readOnly, setReadOnly] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const roleCaps = getRoleCapabilities(state.security.activeRole);
  const canManageMcpInfra = roleCaps.canManageInfrastructure;
  const canRefreshMcp = roleCaps.canBuildAgentsAndTools;
  const [errorBanner, setErrorBanner] = useState<{
    error: string;
    hint?: string;
  } | null>(null);

  // Discovered tool inspection & live execution
  const [toolSearch, setToolSearch] = useState("");
  const [selectedToolName, setSelectedToolName] = useState<string | null>(null);
  const [toolArgsMap, setToolArgsMap] = useState<Record<string, string>>({});
  const [invokingTool, setInvokingTool] = useState(false);
  const [toolCallResult, setToolCallResult] = useState<{
    ok: boolean;
    toolName: string;
    result?: unknown;
    error?: string;
    latencyMs: number;
  } | null>(null);

  // Add custom MCP server modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEndpoint, setNewEndpoint] = useState("");
  const [newTransport, setNewTransport] = useState<"streamable-http" | "sse">(
    "streamable-http"
  );
  const [newDescription, setNewDescription] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/mcp/status")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            githubTokenConfigured?: boolean;
            source?: "session" | "env" | null;
          } | null
        ) => {
          if (cancelled || !data) return;
          setTokenConfigured(Boolean(data.githubTokenConfigured));
          setTokenSource(data.source ?? null);
        }
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedServer = useMemo(
    () =>
      state.mcpServers.find((s) => s.id === selectedId) ??
      state.mcpServers[0] ??
      null,
    [state.mcpServers, selectedId]
  );

  const filteredTools = useMemo(() => {
    if (!selectedServer) return [];
    const q = toolSearch.trim().toLowerCase();
    if (!q) return selectedServer.discoveredTools;
    return selectedServer.discoveredTools.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.description ?? "").toLowerCase().includes(q)
    );
  }, [selectedServer, toolSearch]);

  const activeTool = useMemo(() => {
    if (!selectedServer) return null;
    if (selectedToolName) {
      const match = selectedServer.discoveredTools.find(
        (t) => t.name === selectedToolName
      );
      if (match) return match;
    }
    return selectedServer.discoveredTools[0] ?? null;
  }, [selectedServer, selectedToolName]);

  const activeToolArgs = activeTool
    ? (toolArgsMap[activeTool.name] ?? buildArgsTemplate(activeTool))
    : "{}";

  const connectedCount = state.mcpServers.filter(
    (s) => s.status === "connected"
  ).length;

  const updateServerRecord = (
    serverId: string,
    patch: Partial<MCPServerConfig>
  ) => {
    setState((prev) => ({
      ...prev,
      mcpServers: prev.mcpServers.map((s) =>
        s.id === serverId ? { ...s, ...patch } : s
      ),
    }));
  };

  const handleConnect = async (overrideToken?: string) => {
    if (!selectedServer || connecting) return;
    setConnecting(true);
    setErrorBanner(null);
    setToolCallResult(null);

    const candidateToken =
      overrideToken !== undefined
        ? overrideToken.trim()
        : tokenInput.trim() || undefined;

    try {
      const res = await fetch("/api/mcp/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: selectedServer.endpoint,
          transport: selectedServer.transport,
          isGenuineGitHub: selectedServer.isGenuineGitHub,
          readOnly,
          token: candidateToken,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        serverInfo?: { name?: string; version?: string };
        discoveredTools?: MCPToolSummary[];
        latencyMs?: number;
        source?: "session" | "env" | "none" | null;
        error?: string;
        hint?: string;
      };

      if (!res.ok || !data.ok) {
        const errMsg = data.error || "Failed to connect to MCP server.";
        setErrorBanner({ error: errMsg, hint: data.hint });
        updateServerRecord(selectedServer.id, {
          status: "error",
          lastCheckedAt: new Date().toISOString(),
          lastError: errMsg,
        });

        addActivity({
          type: "mcp",
          title: `MCP handshake failed: ${selectedServer.name}`,
          detail: errMsg,
          status: "error",
          isSimulated: false,
        });
        return;
      }

      const tools = data.discoveredTools ?? [];
      updateServerRecord(selectedServer.id, {
        status: "connected",
        lastCheckedAt: new Date().toISOString(),
        lastError: undefined,
        serverInfo: data.serverInfo,
        discoveredTools: tools,
      });

      if (selectedServer.isGenuineGitHub) {
        setTokenConfigured(true);
        if (data.source === "session" || data.source === "env") {
          setTokenSource(data.source);
        }
        setTokenInput("");
      }

      if (tools.length > 0) {
        setSelectedToolName(tools[0].name);
      }

      addActivity({
        type: "mcp",
        title: `MCP connected: ${selectedServer.name}`,
        detail: `Handshake succeeded; discovered ${tools.length} live tools.`,
        status: "success",
        latencyMs: data.latencyMs,
        isSimulated: false,
      });
    } catch {
      const msg = "Network error reaching the MCP connection API.";
      setErrorBanner({ error: msg });
      updateServerRecord(selectedServer.id, {
        status: "error",
        lastCheckedAt: new Date().toISOString(),
        lastError: msg,
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!selectedServer) return;
    if (selectedServer.isGenuineGitHub) {
      await fetch("/api/mcp/connect", { method: "DELETE" }).catch(() => {});
      const statusRes = await fetch("/api/mcp/status").catch(() => null);
      if (statusRes?.ok) {
        const sData = (await statusRes.json()) as {
          githubTokenConfigured?: boolean;
          source?: "session" | "env" | null;
        };
        setTokenConfigured(Boolean(sData.githubTokenConfigured));
        setTokenSource(sData.source ?? null);
      }
    }

    updateServerRecord(selectedServer.id, {
      status: "disconnected",
      lastError: undefined,
      discoveredTools: [],
      serverInfo: undefined,
    });
    setSelectedToolName(null);
    setToolCallResult(null);
    setErrorBanner(null);

    addActivity({
      type: "mcp",
      title: `MCP disconnected: ${selectedServer.name}`,
      detail: "Closed MCP server connection and cleared discovered tools.",
      status: "success",
      isSimulated: false,
    });
  };

  const handleInvokeMcpTool = async () => {
    if (!selectedServer || !activeTool || invokingTool) return;
    setToolCallResult(null);

    let parsedArgs: Record<string, unknown>;
    try {
      const parsed = JSON.parse(activeToolArgs) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Arguments must be a JSON object.");
      }
      parsedArgs = parsed as Record<string, unknown>;
    } catch (err) {
      setToolCallResult({
        ok: false,
        toolName: activeTool.name,
        error:
          err instanceof Error
            ? `Invalid JSON arguments: ${err.message}`
            : "Invalid JSON arguments.",
        latencyMs: 0,
      });
      return;
    }

    setInvokingTool(true);
    try {
      const res = await fetch("/api/mcp/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: selectedServer.endpoint,
          transport: selectedServer.transport,
          isGenuineGitHub: selectedServer.isGenuineGitHub,
          readOnly,
          toolName: activeTool.name,
          arguments: parsedArgs,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        toolName?: string;
        result?: unknown;
        error?: string;
        latencyMs?: number;
      };

      setToolCallResult({
        ok: Boolean(res.ok && data.ok),
        toolName: activeTool.name,
        result: data.result,
        error: data.error,
        latencyMs: data.latencyMs ?? 0,
      });

      addActivity({
        type: "mcp",
        title: `MCP tool call: ${activeTool.name}`,
        detail: data.ok
          ? `Executed on ${selectedServer.name}`
          : data.error || "MCP tool invocation failed",
        inputPreview: JSON.stringify(parsedArgs, null, 2),
        outputPreview: JSON.stringify(
          data.ok ? data.result : { error: data.error },
          null,
          2
        ),
        href: "/mcp-servers",
        status: res.ok && data.ok ? "success" : "error",
        latencyMs: data.latencyMs,
        isSimulated: false,
      });
    } catch {
      setToolCallResult({
        ok: false,
        toolName: activeTool.name,
        error: "Network error invoking MCP tool.",
        latencyMs: 0,
      });
    } finally {
      setInvokingTool(false);
    }
  };

  const handleAddCustomServer = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    const cleanEndpoint = newEndpoint.trim();
    if (!cleanName || !cleanEndpoint) return;

    const newServer: MCPServerConfig = {
      id: createCustomServerId(),
      name: cleanName,
      description:
        newDescription.trim() ||
        "Custom remote MCP endpoint configured from workspace.",
      endpoint: cleanEndpoint,
      transport: newTransport,
      authType: "none",
      isGenuineGitHub: false,
      status: "disconnected",
      discoveredTools: [],
    };

    setState((prev) => ({
      ...prev,
      mcpServers: [...prev.mcpServers, newServer],
    }));
    setSelectedId(newServer.id);
    setErrorBanner(null);
    setToolCallResult(null);
    setNewName("");
    setNewEndpoint("");
    setNewDescription("");
    setAddModalOpen(false);
  };

  const handleDeleteCustomServer = (serverId: string) => {
    setState((prev) => ({
      ...prev,
      mcpServers: prev.mcpServers.filter((s) => s.id !== serverId),
    }));
    if (selectedId === serverId) {
      setSelectedId("mcp-github-official");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="MCP Servers"
        description="Connect to Model Context Protocol servers, run live protocol handshakes, discover tools, and test real read-only invocations."
        badge={
          <Badge variant={connectedCount > 0 ? "success" : "neutral"} dot>
            {connectedCount > 0
              ? `${connectedCount} Connected`
              : "No Server Connected"}
          </Badge>
        }
        actions={
          <>
            <Link href="/agents">
              <Button variant="secondary" size="sm">
                <Bot className="h-3.5 w-3.5" />
                Use in Agents
              </Button>
            </Link>
            {canManageMcpInfra ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setAddModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Add MCP Server
              </Button>
            ) : (
              <Badge variant="neutral">
                {canRefreshMcp ? "AI Developer · Discover & Invoke" : "Viewer · Read-Only Tools"}
              </Badge>
            )}
          </>
        }
      />

      <div className="grid min-w-0 gap-6 lg:grid-cols-12">
        {/* Left: Configured MCP Server List (4 cols) */}
        <div className="min-w-0 space-y-3 lg:col-span-4">
          {state.mcpServers.map((server) => {
            const isSelected = selectedServer?.id === server.id;
            return (
              <div
                key={server.id}
                onClick={() => {
                  setSelectedId(server.id);
                  setErrorBanner(
                    server.lastError ? { error: server.lastError } : null
                  );
                  setToolCallResult(null);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedId(server.id);
                  }
                }}
                className={`cursor-pointer rounded-xl border p-4 transition-all ${
                  isSelected
                    ? "border-indigo-500 bg-[var(--bg-surface)] ring-2 ring-indigo-500/20 shadow-sm"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-indigo-500/40"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-indigo-600">
                      <Boxes className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {server.name}
                        </h3>
                        {server.isGenuineGitHub && (
                          <Badge variant="info">Official</Badge>
                        )}
                      </div>
                      <p className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                        {server.endpoint}
                      </p>
                    </div>
                  </div>

                  {!server.isGenuineGitHub && canManageMcpInfra && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteCustomServer(server.id);
                      }}
                      className="rounded p-1 text-rose-500 hover:bg-rose-500/10"
                      aria-label={`Remove ${server.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-muted)] pt-2.5">
                  <Badge
                    dot
                    variant={
                      server.status === "connected"
                        ? "success"
                        : server.status === "error"
                          ? "error"
                          : "neutral"
                    }
                  >
                    {server.status === "connected"
                      ? `Connected (${server.discoveredTools.length} tools)`
                      : server.status === "error"
                        ? "Error"
                        : "Disconnected"}
                  </Badge>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                    {server.transport}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Claude-style MCP Inspector & Live Runner (8 cols) */}
        <div className="min-w-0 space-y-5 lg:col-span-8">
          {selectedServer && (
            <>
              <Card>
                <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>{selectedServer.name}</CardTitle>
                      <Badge
                        dot
                        variant={
                          selectedServer.status === "connected"
                            ? "success"
                            : selectedServer.status === "error"
                              ? "error"
                              : "neutral"
                        }
                      >
                        {selectedServer.status === "connected"
                          ? "Connected"
                          : selectedServer.status === "error"
                            ? "Connection Error"
                            : "Disconnected"}
                      </Badge>
                    </div>
                    <CardDescription className="mt-1">
                      {selectedServer.description}
                    </CardDescription>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canRefreshMcp && (
                      <Button
                        variant="primary"
                        size="sm"
                        loading={connecting}
                        onClick={() => void handleConnect()}
                      >
                        <PlugZap className="h-3.5 w-3.5" />
                        {selectedServer.status === "connected"
                          ? "Reconnect & Refresh"
                          : "Connect"}
                      </Button>
                    )}
                    {selectedServer.status === "connected" &&
                      canManageMcpInfra && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleDisconnect()}
                        >
                          <Unplug className="h-3.5 w-3.5" />
                          Disconnect
                        </Button>
                      )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Endpoint & Transport Metadata */}
                  <div className="grid gap-3 rounded-xl border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-3.5 text-xs sm:grid-cols-3">
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Endpoint
                      </span>
                      <span className="mt-1 block truncate font-mono text-[11px] text-[var(--text-primary)]">
                        {selectedServer.endpoint}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Transport
                      </span>
                      <span className="mt-1 block font-mono text-[11px] text-[var(--text-primary)]">
                        {selectedServer.transport}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Server Handshake
                      </span>
                      <span
                        title={
                          selectedServer.serverInfo?.name
                            ? `${selectedServer.serverInfo.name} ${selectedServer.serverInfo.version ?? ""}`
                            : "Not initialized"
                        }
                        className="mt-1 block truncate font-mono text-[11px] text-[var(--text-primary)]"
                      >
                        {selectedServer.serverInfo?.name
                          ? `${selectedServer.serverInfo.name} ${selectedServer.serverInfo.version ?? ""}`
                          : "Not initialized"}
                      </span>
                    </div>
                  </div>

                  {/* GitHub Authentication & Read-Only Guardrail */}
                  {selectedServer.isGenuineGitHub && canManageMcpInfra && (
                    <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                          <KeyRound className="h-3.5 w-3.5 text-indigo-500" />
                          <span>GitHub Authentication (Server-Side Only)</span>
                          {tokenConfigured && (
                            <Badge variant="success">
                              {tokenSource === "env"
                                ? "Env Token Set"
                                : "Session Token Set"}
                            </Badge>
                          )}
                        </div>
                        <a
                          href="https://github.com/settings/personal-access-tokens/new"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          Create read-only GitHub PAT
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>

                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="password"
                          value={tokenInput}
                          onChange={(e) => setTokenInput(e.target.value)}
                          placeholder={
                            tokenConfigured
                              ? "Server token configured (paste new PAT to replace)"
                              : "Paste GitHub Personal Access Token (github_pat_... or ghp_...)"
                          }
                          autoComplete="off"
                          aria-label="GitHub Personal Access Token"
                          className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={connecting}
                          onClick={() => void handleConnect()}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Test & Discover
                        </Button>
                      </div>

                      <div className="flex flex-col gap-2 text-[11px] text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
                          <input
                            type="checkbox"
                            checked={readOnly}
                            onChange={(e) => setReadOnly(e.target.checked)}
                            className="accent-indigo-600"
                          />
                          <Lock className="h-3 w-3 text-emerald-500" />
                          <span>
                            Enforce Read-Only Mode (
                            <code className="font-mono">X-MCP-Readonly: true</code>)
                          </span>
                        </label>
                        <span>
                          Never saved in browser storage; kept in{" "}
                          <code className="font-mono">HttpOnly</code> cookie or{" "}
                          <code className="font-mono">GITHUB_MCP_TOKEN</code>.
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Authentic Error Banner */}
                  {errorBanner && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div className="space-y-1">
                          <div className="font-semibold">
                            {errorBanner.error}
                          </div>
                          {errorBanner.hint && (
                            <p className="opacity-90">{errorBanner.hint}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Discovered MCP Tools Explorer */}
              <Card>
                <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center">
                  <div>
                    <CardTitle>
                      Discovered MCP Tools (
                      {selectedServer.discoveredTools.length})
                    </CardTitle>
                    <CardDescription>
                      Live capabilities advertised by the server during MCP
                      initialization
                    </CardDescription>
                  </div>
                  {selectedServer.discoveredTools.length > 0 && (
                    <div className="relative w-full sm:w-56">
                      <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
                      <input
                        type="text"
                        value={toolSearch}
                        onChange={(e) => setToolSearch(e.target.value)}
                        placeholder="Filter MCP tools..."
                        aria-label="Filter discovered MCP tools"
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  )}
                </CardHeader>

                <CardContent>
                  {selectedServer.discoveredTools.length === 0 ? (
                    <EmptyState
                      icon={Boxes}
                      title="No MCP tools discovered yet"
                      description="Connect to the MCP server with valid credentials to perform the live handshake and list available tools."
                      action={
                        canRefreshMcp ? (
                          <Button
                            variant="primary"
                            size="sm"
                            loading={connecting}
                            onClick={() => void handleConnect()}
                          >
                            <PlugZap className="h-3.5 w-3.5" />
                            Connect & Discover Tools
                          </Button>
                        ) : undefined
                      }
                    />
                  ) : (
                    <div className="grid gap-5 md:grid-cols-12">
                      {/* Tool List */}
                      <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1 md:col-span-5">
                        {filteredTools.map((tool) => {
                          const isCurrent = activeTool?.name === tool.name;
                          return (
                            <button
                              key={tool.name}
                              type="button"
                              onClick={() => {
                                setSelectedToolName(tool.name);
                                setToolCallResult(null);
                              }}
                              className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
                                isCurrent
                                  ? "border-indigo-500 bg-indigo-500/10"
                                  : "border-[var(--border-muted)] bg-[var(--bg-subtle)] hover:border-indigo-500/40"
                              }`}
                            >
                              <div className="truncate font-mono text-xs font-semibold text-[var(--text-primary)]">
                                {tool.name}
                              </div>
                              {tool.description && (
                                <div className="mt-1 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                                  {tool.description}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Tool Invocation Runner */}
                      <div className="space-y-4 md:col-span-7">
                        {activeTool && (
                          <>
                            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                                  {activeTool.name}
                                </span>
                                <Badge variant="info">Live MCP Tool</Badge>
                              </div>
                              {activeTool.description && (
                                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                                  {activeTool.description}
                                </p>
                              )}
                            </div>

                            <div>
                              <label
                                htmlFor="mcp-tool-args"
                                className="block text-xs font-medium text-[var(--text-secondary)]"
                              >
                                Tool Arguments (JSON)
                              </label>
                              <textarea
                                id="mcp-tool-args"
                                rows={5}
                                value={activeToolArgs}
                                onChange={(e) =>
                                  setToolArgsMap((prev) => ({
                                    ...prev,
                                    [activeTool.name]: e.target.value,
                                  }))
                                }
                                className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                              />
                            </div>

                            <Button
                              variant="primary"
                              className="w-full"
                              loading={invokingTool}
                              onClick={() => void handleInvokeMcpTool()}
                            >
                              <Play className="h-3.5 w-3.5" />
                              Invoke Live MCP Tool
                            </Button>

                            {toolCallResult && (
                              <div
                                className={`rounded-xl border p-3.5 text-xs ${
                                  toolCallResult.ok
                                    ? "border-emerald-500/30 bg-emerald-500/5"
                                    : "border-rose-500/30 bg-rose-500/10"
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span
                                    className={`inline-flex items-center gap-1.5 font-semibold ${
                                      toolCallResult.ok
                                        ? "text-emerald-700 dark:text-emerald-300"
                                        : "text-rose-700 dark:text-rose-300"
                                    }`}
                                  >
                                    {toolCallResult.ok ? (
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                    ) : (
                                      <AlertTriangle className="h-3.5 w-3.5" />
                                    )}
                                    {toolCallResult.ok
                                      ? "MCP Response Received"
                                      : "MCP Invocation Error"}
                                  </span>
                                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                                    {toolCallResult.latencyMs}ms
                                  </span>
                                </div>

                                {toolCallResult.error ? (
                                  <p className="mt-2 text-rose-700 dark:text-rose-300">
                                    {toolCallResult.error}
                                  </p>
                                ) : (
                                  <pre className="mt-2.5 max-h-64 overflow-auto rounded-lg border border-[var(--border-muted)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
                                    {JSON.stringify(
                                      toolCallResult.result,
                                      null,
                                      2
                                    )}
                                  </pre>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>

      {/* Add Custom MCP Server Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <Card className="max-h-[90vh] w-full max-w-md overflow-y-auto shadow-2xl">
            <CardHeader>
              <div>
                <CardTitle>Add MCP Server</CardTitle>
                <CardDescription>
                  Register a remote HTTPS MCP endpoint (Streamable HTTP or SSE)
                </CardDescription>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                aria-label="Close add MCP server dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddCustomServer} className="space-y-4">
                <div>
                  <label
                    htmlFor="mcp-add-name"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Server Name
                  </label>
                  <input
                    id="mcp-add-name"
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Docs MCP Server"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="mcp-add-endpoint"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    HTTPS Endpoint URL
                  </label>
                  <input
                    id="mcp-add-endpoint"
                    type="url"
                    required
                    value={newEndpoint}
                    onChange={(e) => setNewEndpoint(e.target.value)}
                    placeholder="https://example.com/mcp"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="mcp-add-transport"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Transport
                  </label>
                  <select
                    id="mcp-add-transport"
                    value={newTransport}
                    onChange={(e) =>
                      setNewTransport(
                        e.target.value === "sse" ? "sse" : "streamable-http"
                      )
                    }
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="streamable-http">Streamable HTTP</option>
                    <option value="sse">Server-Sent Events (SSE)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="mcp-add-desc"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Description
                  </label>
                  <input
                    id="mcp-add-desc"
                    type="text"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Describe capabilities exposed by this MCP server"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="flex items-start gap-2 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-2.5 text-[11px] text-[var(--text-muted)]">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                  <span>
                    Private/local IP ranges and non-HTTPS URLs are blocked by
                    server endpoint validation.
                  </span>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setAddModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Save Server
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
