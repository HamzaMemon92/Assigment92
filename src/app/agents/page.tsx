"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  Boxes,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  MessageSquare,
  MessageSquarePlus,
  Plus,
  Search,
  Send,
  Trash2,
  User,
  Wrench,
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
import { MarkdownMessage } from "@/components/ui/markdown-message";
import { usePlatform } from "@/context/platform-context";
import { getRoleCapabilities } from "@/lib/auth-accounts";
import {
  agentChatsStore,
  usePersistedStore,
  type StoredAgentChatMessage,
} from "@/lib/chat-store";
import { consumeSseResponse } from "@/lib/sse";
import type { AIAgent, MCPToolSummary, ProviderId } from "@/types/platform";

type AgentChatMessage = StoredAgentChatMessage;
type TraceItem = NonNullable<AgentChatMessage["trace"]>[number];

interface AgentStreamState {
  statusText: string;
  activeToolLabel?: string;
  liveTrace: TraceItem[];
  streamingContent: string;
  fallbackNotice?: string;
}

let agentSeq = 0;
function nextId(prefix: string): string {
  agentSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${agentSeq}`;
}

function getSuggestedPromptsForAgent(agent: AIAgent, toolSlugs: string[]): string[] {
  const prompts: string[] = [];
  if (toolSlugs.includes("order_status") && toolSlugs.includes("calculator")) {
    prompts.push("Check order ORD-1089 and calculate 18% GST on 1890");
  } else if (toolSlugs.includes("order_status")) {
    prompts.push("Check shipment status for order ORD-1042");
  }
  if (toolSlugs.includes("ticket_lookup")) {
    prompts.push("Check high priority support tickets and 3 business days SLA");
  }
  if (toolSlugs.includes("web_search")) {
    prompts.push("Search Wikipedia for Model Context Protocol");
  }
  if (toolSlugs.includes("log_extractor")) {
    prompts.push(
      "Analyze log: 2026-12-27 ERROR HTTP 500 from 203.0.113.89 user ops@aether.in tx_559201"
    );
  }
  if (agent.assignedMcpTools.includes("get_me")) {
    prompts.push("Check my GitHub profile via get_me");
  }
  if (agent.assignedMcpTools.includes("search_repositories")) {
    prompts.push("Search GitHub repositories for vercel/next.js");
  }
  if (prompts.length === 0) {
    prompts.push("Hello! What tools and capabilities do you have assigned?");
  }
  return prompts.slice(0, 3);
}

export default function AgentsPage() {
  const { state, setState, addActivity } = usePlatform();

  const [selectedAgentId, setSelectedAgentId] = useState<string>(
    state.agents[0]?.id ?? ""
  );
  const [chatHistoryMap, setChatHistoryMap] =
    usePersistedStore(agentChatsStore);
  const [chatInput, setChatInput] = useState("");
  const [autoFallback, setAutoFallback] = useState(true);
  const [runningChat, setRunningChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [streamState, setStreamState] = useState<AgentStreamState | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [showCapabilities, setShowCapabilities] = useState(false);
  const [agentSearch, setAgentSearch] = useState("");
  const chatContainerRef = useRef<HTMLDivElement | null>(null);

  // Builder modal state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formInstructions, setFormInstructions] = useState("");
  const [formProviderId, setFormProviderId] = useState<ProviderId>("demo");
  const [formModel, setFormModel] = useState("demo-assistant-v1");
  const [formToolIds, setFormToolIds] = useState<string[]>([]);
  const [formMcpTools, setFormMcpTools] = useState<string[]>([]);
  const [formEnabled, setFormEnabled] = useState(true);
  const [mcpFilter, setMcpFilter] = useState("");

  const activeAgent = useMemo(
    () =>
      state.agents.find((a) => a.id === selectedAgentId) ??
      state.agents[0] ??
      null,
    [state.agents, selectedAgentId]
  );

  const githubMcp = useMemo(
    () => state.mcpServers.find((s) => s.isGenuineGitHub) ?? state.mcpServers[0],
    [state.mcpServers]
  );

  const discoveredMcpTools = useMemo<MCPToolSummary[]>(() => {
    const all: MCPToolSummary[] = [];
    for (const srv of state.mcpServers) {
      if (srv.status === "connected") {
        for (const t of srv.discoveredTools) {
          if (!all.some((existing) => existing.name === t.name)) {
            all.push(t);
          }
        }
      }
    }
    return all;
  }, [state.mcpServers]);

  const filteredMcpChoices = useMemo(() => {
    const q = mcpFilter.trim().toLowerCase();
    if (!q) return discoveredMcpTools;
    return discoveredMcpTools.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.description ?? "").toLowerCase().includes(q)
    );
  }, [discoveredMcpTools, mcpFilter]);

  const activeAgentMessages = activeAgent
    ? (chatHistoryMap[activeAgent.id] ?? [])
    : [];

  const filteredAgents = useMemo(() => {
    const q = agentSearch.trim().toLowerCase();
    if (!q) return state.agents;
    return state.agents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.model.toLowerCase().includes(q) ||
        a.providerId.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
    );
  }, [state.agents, agentSearch]);

  useEffect(() => {
    const el = chatContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [
    activeAgentMessages.length,
    runningChat,
    selectedAgentId,
    streamState?.streamingContent,
    streamState?.liveTrace.length,
  ]);

  const activeAgentTools = useMemo(() => {
    if (!activeAgent) return [];
    return state.tools.filter((t) =>
      activeAgent.assignedToolIds.includes(t.id)
    );
  }, [activeAgent, state.tools]);

  const suggestedPrompts = useMemo(() => {
    if (!activeAgent) return [];
    return getSuggestedPromptsForAgent(
      activeAgent,
      activeAgentTools.map((t) => t.slug)
    );
  }, [activeAgent, activeAgentTools]);

  const enabledProviders = useMemo(
    () => state.providers.filter((p) => p.enabled),
    [state.providers]
  );

  const formSelectedProvider = useMemo(
    () =>
      state.providers.find((p) => p.id === formProviderId) ??
      enabledProviders[0] ??
      state.providers[0],
    [state.providers, enabledProviders, formProviderId]
  );

  const openCreateModal = () => {
    const defaultProv =
      enabledProviders.find((p) => p.id === "ollama" && p.status === "ready") ??
      enabledProviders.find(
        (p) => p.id === "openrouter" && p.status === "ready"
      ) ??
      enabledProviders.find((p) => p.id === "gemini" && p.status === "ready") ??
      enabledProviders.find((p) => p.id === "demo") ??
      enabledProviders[0] ??
      state.providers[0];
    setEditingAgentId(null);
    setFormName("");
    setFormDescription("");
    setFormInstructions(
      "You are a helpful AI agent inside the Aether AI Control Plane. Use your assigned tools accurately and summarize clearly."
    );
    setFormProviderId(defaultProv.id);
    setFormModel(defaultProv.defaultModel);
    setFormToolIds(["tool-calculator"]);
    setFormMcpTools([]);
    setFormEnabled(true);
    setMcpFilter("");
    setBuilderOpen(true);
  };

  const openEditModal = (agent: AIAgent) => {
    setEditingAgentId(agent.id);
    setFormName(agent.name);
    setFormDescription(agent.description);
    setFormInstructions(agent.instructions);
    setFormProviderId(agent.providerId);
    setFormModel(agent.model);
    setFormToolIds(agent.assignedToolIds);
    setFormMcpTools(agent.assignedMcpTools);
    setFormEnabled(agent.enabled);
    setMcpFilter("");
    setBuilderOpen(true);
  };

  const handleSaveAgent = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) return;

    const now = new Date().toISOString();

    if (editingAgentId) {
      setState((prev) => ({
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === editingAgentId
            ? {
                ...a,
                name: cleanName,
                description: formDescription.trim() || "Custom AI agent.",
                instructions: formInstructions.trim(),
                providerId: formProviderId,
                model: formModel,
                assignedToolIds: formToolIds,
                assignedMcpTools: formMcpTools,
                enabled: formEnabled,
                updatedAt: now,
              }
            : a
        ),
      }));
      addActivity({
        type: "agent",
        title: `Updated agent: ${cleanName}`,
        detail: `${formToolIds.length} platform tools, ${formMcpTools.length} MCP capabilities`,
        provider: formProviderId,
        model: formModel,
        status: "success",
        isSimulated: false,
      });
    } else {
      const created: AIAgent = {
        id: nextId("agent"),
        name: cleanName,
        description:
          formDescription.trim() ||
          "Dynamically configured AI agent with assigned tools and MCP capabilities.",
        instructions: formInstructions.trim(),
        providerId: formProviderId,
        model: formModel,
        assignedToolIds: formToolIds,
        assignedMcpTools: formMcpTools,
        enabled: formEnabled,
        createdAt: now,
        updatedAt: now,
      };
      setState((prev) => ({
        ...prev,
        agents: [created, ...prev.agents],
      }));
      setSelectedAgentId(created.id);
      addActivity({
        type: "agent",
        title: `Created agent: ${cleanName}`,
        detail: `${formToolIds.length} platform tools, ${formMcpTools.length} MCP capabilities`,
        provider: formProviderId,
        model: formModel,
        status: "success",
        isSimulated: false,
      });
    }

    setBuilderOpen(false);
  };

  const toggleAgentEnabled = (agentId: string) => {
    setState((prev) => ({
      ...prev,
      agents: prev.agents.map((a) =>
        a.id === agentId ? { ...a, enabled: !a.enabled } : a
      ),
    }));
  };

  const deleteAgent = (agentId: string) => {
    setState((prev) => ({
      ...prev,
      agents: prev.agents.filter((a) => a.id !== agentId),
    }));
    if (selectedAgentId === agentId) {
      const next = state.agents.find((a) => a.id !== agentId);
      setSelectedAgentId(next?.id ?? "");
    }
  };

  const toggleToolSelection = (toolId: string) => {
    setFormToolIds((prev) =>
      prev.includes(toolId)
        ? prev.filter((id) => id !== toolId)
        : [...prev, toolId]
    );
  };

  const toggleMcpSelection = (toolName: string) => {
    setFormMcpTools((prev) =>
      prev.includes(toolName)
        ? prev.filter((n) => n !== toolName)
        : [...prev, toolName]
    );
  };

  const selectReadOnlyGitHubPack = () => {
    const preferred = [
      "get_me",
      "search_repositories",
      "get_file_contents",
      "list_issues",
      "search_issues",
    ];
    const available = discoveredMcpTools
      .map((t) => t.name)
      .filter((name) => preferred.includes(name));
    setFormMcpTools((prev) => Array.from(new Set([...prev, ...available])));
  };

  const sendAgentMessage = async (promptOverride?: string) => {
    if (!activeAgent || runningChat) return;
    const text = (promptOverride ?? chatInput).trim();
    if (!text) return;

    setChatError(null);
    const userMsg: AgentChatMessage = {
      id: nextId("u"),
      role: "user",
      content: text,
    };

    const nextHistory = [...activeAgentMessages, userMsg];
    setChatHistoryMap((prev) => ({
      ...prev,
      [activeAgent.id]: nextHistory,
    }));
    if (!promptOverride) setChatInput("");
    setRunningChat(true);
    setStreamState({
      statusText: `Connecting to ${activeAgent.providerId}/${activeAgent.model}...`,
      liveTrace: [],
      streamingContent: "",
    });

    const assignedMcpSummaries = discoveredMcpTools.filter((t) =>
      activeAgent.assignedMcpTools.includes(t.name)
    );

    const ollamaProvider = state.providers.find((p) => p.id === "ollama");

    const commitAssistantResult = (data: {
      reply: string;
      providerId?: ProviderId;
      model?: string;
      isSimulated?: boolean;
      trace?: TraceItem[];
      usage?: { totalTokens?: number };
      latencyMs?: number;
      fallbackUsed?: { from: string; to: string; reason: string };
    }) => {
      const fallbackNotice = data.fallbackUsed
        ? `Auto-fallback: ${data.fallbackUsed.from} → ${data.fallbackUsed.to}${
            data.fallbackUsed.reason ? ` (${data.fallbackUsed.reason})` : ""
          }`
        : undefined;

      const assistantMsg: AgentChatMessage = {
        id: nextId("a"),
        role: "assistant",
        content: data.reply,
        model: data.model ?? activeAgent.model,
        isSimulated: Boolean(data.isSimulated),
        fallbackNotice,
        trace: data.trace ?? [],
        tokensUsed: data.usage?.totalTokens,
        latencyMs: data.latencyMs,
      };

      setChatHistoryMap((prev) => ({
        ...prev,
        [activeAgent.id]: [...nextHistory, assistantMsg],
      }));

      addActivity({
        type: "agent",
        title: fallbackNotice
          ? `Agent fallback: ${activeAgent.name}`
          : `Agent run: ${activeAgent.name}`,
        detail: `${(data.trace ?? []).length} tool step(s) · ${text.slice(0, 60)}`,
        inputPreview: text,
        outputPreview: data.reply,
        href: "/agents",
        provider: data.providerId ?? activeAgent.providerId,
        model: data.model ?? activeAgent.model,
        status: data.isSimulated ? "simulated" : "success",
        tokensUsed: data.usage?.totalTokens,
        latencyMs: data.latencyMs,
        isSimulated: Boolean(data.isSimulated),
      });
    };

    const recordAgentError = (msg: string) => {
      setChatError(msg);
      addActivity({
        type: "agent",
        title: `Agent error: ${activeAgent.name}`,
        detail: msg,
        inputPreview: text,
        outputPreview: msg,
        href: "/agents",
        provider: activeAgent.providerId,
        model: activeAgent.model,
        status: "error",
        isSimulated: false,
      });
    };

    try {
      const res = await fetch("/api/agents/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agent: {
            id: activeAgent.id,
            name: activeAgent.name,
            instructions: activeAgent.instructions,
            providerId: activeAgent.providerId,
            model: activeAgent.model,
            enabled: activeAgent.enabled,
          },
          messages: nextHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          assignedTools: activeAgentTools,
          mcpServer: githubMcp
            ? {
                endpoint: githubMcp.endpoint,
                transport: githubMcp.transport,
                isGenuineGitHub: githubMcp.isGenuineGitHub,
                readOnly: true,
                status: githubMcp.status,
              }
            : undefined,
          assignedMcpTools: assignedMcpSummaries,
          maxInputTokens: state.security.defaultMaxInputTokens,
          maxOutputTokens: state.security.defaultMaxOutputTokens,
          maxRequestsPerMinute: state.security.maxRequestsPerMinute,
          sessionId: state.session.userId,
          autoFallback,
          ollamaModel: ollamaProvider?.defaultModel || "qwen2.5:1.5b",
          stream: true,
        }),
      });

      const contentType = res.headers.get("content-type") ?? "";
      if (res.ok && contentType.includes("text/event-stream")) {
        let receivedDone = false;
        let receivedError: string | null = null;

        await consumeSseResponse<{
          reply: string;
          providerId?: ProviderId;
          model?: string;
          isSimulated?: boolean;
          trace?: TraceItem[];
          usage?: { totalTokens?: number };
          latencyMs?: number;
          fallbackUsed?: { from: string; to: string; reason: string };
        }>(res, {
          onStatus: ({ message }) => {
            setStreamState((prev) =>
              prev ? { ...prev, statusText: message } : prev
            );
          },
          onToolStart: ({ kind, toolName }) => {
            const label = `${kind === "mcp" ? "Live MCP" : "Tool"}: ${toolName}`;
            setStreamState((prev) =>
              prev ? { ...prev, activeToolLabel: label } : prev
            );
          },
          onToolDone: (step) => {
            const traceStep = step as TraceItem;
            setStreamState((prev) =>
              prev
                ? {
                    ...prev,
                    activeToolLabel: undefined,
                    liveTrace: [...prev.liveTrace, traceStep],
                  }
                : prev
            );
          },
          onFallback: ({ from, to, reason }) => {
            setStreamState((prev) =>
              prev
                ? {
                    ...prev,
                    fallbackNotice: `Auto-fallback: ${from} → ${to}${
                      reason ? ` (${reason})` : ""
                    }`,
                  }
                : prev
            );
          },
          onDelta: ({ text: chunk }) => {
            setStreamState((prev) =>
              prev
                ? { ...prev, streamingContent: prev.streamingContent + chunk }
                : prev
            );
          },
          onDone: (payload) => {
            receivedDone = true;
            commitAssistantResult(payload);
          },
          onError: ({ error: errMsg }) => {
            receivedError = errMsg || "Agent execution failed.";
          },
        });

        if (receivedError) {
          recordAgentError(receivedError);
        } else if (!receivedDone) {
          recordAgentError("Agent stream ended before returning a result.");
        }
        return;
      }

      const data = (await res.json()) as {
        reply?: string;
        providerId?: ProviderId;
        model?: string;
        isSimulated?: boolean;
        trace?: TraceItem[];
        usage?: { totalTokens?: number };
        latencyMs?: number;
        fallbackUsed?: { from: string; to: string; reason: string };
        error?: string;
      };

      if (!res.ok || !data.reply) {
        recordAgentError(data.error || "Agent execution failed.");
        return;
      }

      commitAssistantResult({
        reply: data.reply,
        providerId: data.providerId,
        model: data.model,
        isSimulated: data.isSimulated,
        trace: data.trace,
        usage: data.usage,
        latencyMs: data.latencyMs,
        fallbackUsed: data.fallbackUsed,
      });
    } catch {
      setChatError("Network error communicating with /api/agents/run.");
    } finally {
      setStreamState(null);
      setRunningChat(false);
    }
  };

  const copyAgentMessage = (id: string, content: string) => {
    void navigator.clipboard.writeText(content);
    setCopiedMsgId(id);
    setTimeout(() => setCopiedMsgId((curr) => (curr === id ? null : curr)), 1500);
  };

  const activeAgentCount = state.agents.filter((a) => a.enabled).length;
  const canBuildAgents = getRoleCapabilities(
    state.security.activeRole
  ).canBuildAgentsAndTools;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            AI Agents
          </h1>
          <Badge variant="brand" dot>
            {activeAgentCount} / {state.agents.length} Active
          </Badge>
          <span className="hidden text-xs text-[var(--text-muted)] md:inline">
            • Combine LLMs, instructions, tools &amp; GitHub MCP
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/mcp-servers">
            <Button variant="secondary" size="sm">
              <Boxes className="h-3.5 w-3.5" />
              MCP ({discoveredMcpTools.length} tools)
            </Button>
          </Link>
          {canBuildAgents ? (
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <Plus className="h-3.5 w-3.5" />
              Create Agent
            </Button>
          ) : (
            <Badge variant="neutral">Viewer · Test Chat Only</Badge>
          )}
        </div>
      </div>

      {state.agents.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={Bot}
              title="No AI agents configured"
              description="Create your first agent and attach platform tools or discovered GitHub MCP capabilities."
              action={
                canBuildAgents ? (
                  <Button variant="primary" size="sm" onClick={openCreateModal}>
                    <Plus className="h-3.5 w-3.5" />
                    Create Agent
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          {/* Left: Compact Scrollable Agent Rail (4 cols) */}
          <Card className="flex flex-col overflow-hidden lg:col-span-4 lg:h-[calc(100vh-8.25rem)] lg:min-h-[480px] lg:max-h-[820px]">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Agents ({filteredAgents.length})
              </span>
              <div className="relative flex-1 max-w-[190px]">
                <Search className="pointer-events-none absolute top-1.5 left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={agentSearch}
                  onChange={(e) => setAgentSearch(e.target.value)}
                  placeholder="Search agents..."
                  aria-label="Filter configured agents"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 pr-2.5 pl-7 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="min-h-0 max-h-[240px] flex-1 space-y-1.5 overflow-y-auto p-2.5 lg:max-h-none">
              {filteredAgents.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No agents match &quot;{agentSearch}&quot;.
                </p>
              ) : (
                filteredAgents.map((agent) => {
                  const isSelected = activeAgent?.id === agent.id;
                  const savedCount = chatHistoryMap[agent.id]?.length ?? 0;
                  return (
                    <div
                      key={agent.id}
                      onClick={() => {
                        setSelectedAgentId(agent.id);
                        setChatError(null);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedAgentId(agent.id);
                        }
                      }}
                      className={`group cursor-pointer select-none rounded-xl border px-3 py-2.5 transition-all ${
                        isSelected
                          ? "border-indigo-500 bg-indigo-500/[0.08] ring-1 ring-indigo-500/30 shadow-xs"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-indigo-500/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <div className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                            <Bot className="h-3.5 w-3.5" />
                            <span
                              className={`absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full ring-2 ring-[var(--bg-surface)] ${
                                agent.enabled ? "bg-emerald-500" : "bg-slate-400"
                              }`}
                            />
                          </div>
                          <h3 className="truncate text-xs font-semibold text-[var(--text-primary)]">
                            {agent.name}
                          </h3>
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5">
                          {canBuildAgents && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(agent);
                                }}
                                title={`Edit ${agent.name}`}
                                aria-label={`Edit ${agent.name}`}
                                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteAgent(agent.id);
                                }}
                                title={`Delete ${agent.name}`}
                                aria-label={`Delete ${agent.name}`}
                                className="rounded p-1 text-rose-500/75 hover:bg-rose-500/10 hover:text-rose-500"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            role="switch"
                            aria-checked={agent.enabled}
                            aria-label={`Toggle ${agent.name}`}
                            disabled={!canBuildAgents}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (canBuildAgents) toggleAgentEnabled(agent.id);
                            }}
                            className={`relative ml-1 inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                              agent.enabled
                                ? "bg-indigo-600"
                                : "bg-slate-300 dark:bg-slate-700"
                            }`}
                          >
                            <span
                              className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                                agent.enabled ? "translate-x-3.5" : "translate-x-0.5"
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2 pl-8 text-[10px] text-[var(--text-muted)]">
                        <span className="truncate font-mono">
                          {agent.providerId}/{agent.model}
                        </span>
                        <span className="shrink-0 font-mono">
                          {agent.assignedToolIds.length}T
                          {agent.assignedMcpTools.length > 0
                            ? ` · ${agent.assignedMcpTools.length}M`
                            : ""}
                          {savedCount > 0 ? ` · ${savedCount} msg` : ""}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          {/* Right: Spacious Interactive Agent Chat Workspace (8 cols) */}
          <Card className="flex h-[540px] flex-col overflow-hidden lg:col-span-8 lg:h-[calc(100vh-8.25rem)] lg:min-h-[480px] lg:max-h-[820px]">
            {activeAgent && (
              <>
                <CardHeader className="shrink-0 flex-col gap-2 py-2.5 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="truncate">{activeAgent.name}</CardTitle>
                      <Badge
                        variant={activeAgent.enabled ? "success" : "neutral"}
                        dot
                      >
                        {activeAgent.enabled ? "Active" : "Paused"}
                      </Badge>
                      <span className="hidden font-mono text-[11px] text-[var(--text-muted)] xl:inline">
                        {activeAgent.providerId}/{activeAgent.model}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowCapabilities((v) => !v)}
                      title="Show or hide assigned tools & MCP capabilities"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      <span>
                        Tools ({activeAgentTools.length + activeAgent.assignedMcpTools.length})
                      </span>
                    </Button>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
                      <input
                        type="checkbox"
                        checked={autoFallback}
                        onChange={(e) => setAutoFallback(e.target.checked)}
                        className="accent-indigo-600"
                      />
                      Auto-Fallback
                    </label>
                    {canBuildAgents && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openEditModal(activeAgent)}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Configure
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={activeAgentMessages.length === 0 || runningChat}
                      title="Start a new chat with this agent"
                      onClick={() => {
                        setChatHistoryMap((prev) => ({
                          ...prev,
                          [activeAgent.id]: [],
                        }));
                        setChatError(null);
                      }}
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      New Chat
                    </Button>
                  </div>
                </CardHeader>

                {/* Collapsible Assigned Capabilities Strip */}
                {showCapabilities && (
                  <div className="flex max-h-20 shrink-0 flex-wrap items-center gap-1.5 overflow-y-auto border-b border-[var(--border-muted)] bg-[var(--bg-subtle)] px-4 py-2 text-[11px]">
                    <span className="font-medium text-[var(--text-muted)]">
                      Assigned:
                    </span>
                    {activeAgentTools.map((t) => (
                      <span
                        key={t.id}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                      >
                        {t.slug}
                      </span>
                    ))}
                    {activeAgent.assignedMcpTools.map((m) => (
                      <span
                        key={m}
                        className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-700 dark:text-sky-300"
                      >
                        mcp:{m}
                      </span>
                    ))}
                    {activeAgentTools.length === 0 &&
                      activeAgent.assignedMcpTools.length === 0 && (
                        <span className="text-[var(--text-muted)]">
                          None attached (click Configure to assign tools or GitHub MCP)
                        </span>
                      )}
                  </div>
                )}

                {/* Conversation Thread (Recessed Canvas Well · Internal Scroll Only) */}
                <div
                  ref={chatContainerRef}
                  className="min-h-0 flex-1 space-y-3.5 overflow-y-auto bg-[var(--bg-canvas)]/60 p-4"
                >
                  {activeAgentMessages.length === 0 && !runningChat ? (
                    <div className="flex h-full flex-col items-center justify-center py-4 text-center">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-indigo-500 shadow-xs">
                        <MessageSquare className="h-5 w-5" />
                      </div>
                      <h3 className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
                        Test {activeAgent.name}
                      </h3>
                      <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">
                        Send a message below to see live SSE tool execution and
                        formatted responses from {activeAgent.model}.
                      </p>
                      <div className="mt-3.5 flex flex-wrap justify-center gap-2">
                        {suggestedPrompts.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => void sendAgentMessage(p)}
                            className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] shadow-xs transition-colors hover:border-indigo-500/40 hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-300"
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    activeAgentMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex gap-2.5 ${
                          msg.role === "user" ? "justify-end" : "justify-start"
                        }`}
                      >
                        {msg.role === "assistant" && (
                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
                            <Bot className="h-3.5 w-3.5" />
                          </div>
                        )}

                        <div
                          className={`min-w-0 max-w-[88%] overflow-hidden rounded-2xl border ${
                            msg.role === "user"
                              ? "border-indigo-500/80 bg-indigo-600 px-3.5 py-2.5 text-white shadow-sm"
                              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                          }`}
                        >
                          {msg.role === "assistant" && (
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-muted)] bg-[var(--bg-subtle)]/70 px-3.5 py-1.5 text-[10px]">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {activeAgent.name}
                                </span>
                                <Badge
                                  variant={
                                    msg.isSimulated ? "simulated" : "success"
                                  }
                                >
                                  {msg.isSimulated ? "Simulated" : "Live"}
                                </Badge>
                                <span className="font-mono text-[var(--text-muted)]">
                                  {msg.model}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  copyAgentMessage(msg.id, msg.content)
                                }
                                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                              >
                                {copiedMsgId === msg.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-500" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                          )}

                          <div
                            className={
                              msg.role === "assistant"
                                ? "space-y-2.5 px-4 py-3"
                                : ""
                            }
                          >
                            {msg.fallbackNotice && (
                              <div className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                <AlertTriangle className="h-3 w-3" />
                                {msg.fallbackNotice}
                              </div>
                            )}

                            {/* Compact Collapsible Tool & MCP Execution Trace */}
                            {msg.trace && msg.trace.length > 0 && (
                              <details className="rounded-xl border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2">
                                <summary className="flex cursor-pointer items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-secondary)]">
                                  <span className="flex min-w-0 items-center gap-2 truncate">
                                    {msg.trace.every((s) => s.ok) ? (
                                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                                    ) : (
                                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                    )}
                                    <span className="truncate">
                                      Execution Trace ({msg.trace.length}):{" "}
                                      <span className="font-mono text-[var(--text-primary)]">
                                        {msg.trace
                                          .map((s) => s.toolName)
                                          .join(", ")}
                                      </span>
                                    </span>
                                  </span>
                                  <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                                    {msg.trace.reduce(
                                      (acc, s) => acc + s.latencyMs,
                                      0
                                    )}
                                    ms · Inspect
                                  </span>
                                </summary>
                                <div className="mt-2 space-y-1.5 border-t border-[var(--border-muted)] pt-2">
                                  {msg.trace.map((step) => (
                                    <details
                                      key={step.id}
                                      className="rounded-lg border border-[var(--border-muted)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                                    >
                                      <summary className="flex cursor-pointer items-center justify-between gap-2 text-[11px] font-medium">
                                        <span className="flex items-center gap-1.5">
                                          {step.ok ? (
                                            <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                                          ) : (
                                            <AlertTriangle className="h-3 w-3 text-rose-500" />
                                          )}
                                          <Badge
                                            variant={
                                              step.kind === "mcp"
                                                ? "info"
                                                : "neutral"
                                            }
                                          >
                                            {step.kind === "mcp"
                                              ? "Live MCP"
                                              : "Tool"}
                                          </Badge>
                                          <span className="font-mono text-[var(--text-primary)]">
                                            {step.toolName}
                                          </span>
                                        </span>
                                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                                          {step.latencyMs}ms
                                        </span>
                                      </summary>
                                      <pre className="mt-2 max-h-40 overflow-auto rounded border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-2 font-mono text-[10px] text-[var(--text-primary)]">
                                        {JSON.stringify(
                                          {
                                            arguments: step.arguments,
                                            ...(step.error
                                              ? { error: step.error }
                                              : { output: step.output }),
                                          },
                                          null,
                                          2
                                        )}
                                      </pre>
                                    </details>
                                  ))}
                                </div>
                              </details>
                            )}

                            <MarkdownMessage
                              content={msg.content}
                              tone={msg.role}
                            />

                            {msg.role === "assistant" &&
                              (msg.tokensUsed !== undefined ||
                                msg.latencyMs !== undefined) && (
                                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-muted)] pt-2 font-mono text-[10px] text-[var(--text-muted)]">
                                  {msg.tokensUsed !== undefined && (
                                    <span>{msg.tokensUsed} tok</span>
                                  )}
                                  {msg.latencyMs !== undefined && (
                                    <span>• {msg.latencyMs}ms</span>
                                  )}
                                </div>
                              )}
                          </div>
                        </div>

                        {msg.role === "user" && (
                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-500/40 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                            <User className="h-3.5 w-3.5" />
                          </div>
                        )}
                      </div>
                    ))
                  )}

                  {/* Live SSE Streaming Bubble */}
                  {runningChat && streamState && (
                    <div className="flex justify-start gap-2.5">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
                        <Bot className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 max-w-[88%] flex-1 overflow-hidden rounded-2xl border border-indigo-500/45 bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-muted)] bg-indigo-500/[0.08] px-3.5 py-1.5 text-[11px]">
                          <span className="inline-flex items-center gap-2 font-medium text-indigo-600 dark:text-indigo-300">
                            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                            {streamState.statusText}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--text-muted)]">
                            SSE Live
                          </span>
                        </div>

                        <div className="space-y-2.5 px-4 py-3">
                          {streamState.fallbackNotice && (
                            <div className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                              <AlertTriangle className="h-3 w-3" />
                              {streamState.fallbackNotice}
                            </div>
                          )}

                          {(streamState.liveTrace.length > 0 ||
                            streamState.activeToolLabel) && (
                            <div className="space-y-1.5 rounded-xl border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-2.5">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                Live Execution Trace
                              </div>
                              {streamState.liveTrace.map((step) => (
                                <div
                                  key={step.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px]"
                                >
                                  <span className="flex items-center gap-1.5">
                                    {step.ok ? (
                                      <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                                    ) : (
                                      <AlertTriangle className="h-3 w-3 text-rose-500" />
                                    )}
                                    <Badge
                                      variant={
                                        step.kind === "mcp" ? "info" : "neutral"
                                      }
                                    >
                                      {step.kind === "mcp" ? "Live MCP" : "Tool"}
                                    </Badge>
                                    <span className="font-mono text-[var(--text-primary)]">
                                      {step.toolName}
                                    </span>
                                  </span>
                                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                                    {step.latencyMs}ms
                                  </span>
                                </div>
                              ))}
                              {streamState.activeToolLabel && (
                                <div className="flex items-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                                  <span className="h-2 w-2 animate-ping rounded-full bg-indigo-500" />
                                  Running {streamState.activeToolLabel}...
                                </div>
                              )}
                            </div>
                          )}

                          {streamState.streamingContent ? (
                            <div>
                              <MarkdownMessage
                                content={streamState.streamingContent}
                                tone="assistant"
                              />
                              <span className="mt-1 inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-indigo-500" />
                            </div>
                          ) : (
                            <p className="text-xs text-[var(--text-muted)]">
                              Waiting for streamed tokens...
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {chatError && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-300">
                      <div className="flex items-center gap-2 font-semibold">
                        <AlertTriangle className="h-4 w-4" />
                        {chatError}
                      </div>
                    </div>
                  )}
                </div>

                {/* Chat Input */}
                <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void sendAgentMessage();
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1.5 shadow-xs focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={`Ask ${activeAgent.name}...`}
                      className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="primary"
                      loading={runningChat}
                      disabled={!chatInput.trim()}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Run
                    </Button>
                  </form>
                </div>
              </>
            )}
          </Card>
        </div>
      )}

      {/* Agent Builder Modal (Create / Edit) */}
      {builderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <Card className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden shadow-2xl">
            <CardHeader>
              <div>
                <CardTitle>
                  {editingAgentId ? "Edit AI Agent" : "Create AI Agent"}
                </CardTitle>
                <CardDescription>
                  Configure model, instructions, platform tools, and live MCP
                  capabilities.
                </CardDescription>
              </div>
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                aria-label="Close agent builder"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>

            <form
              onSubmit={handleSaveAgent}
              className="flex-1 space-y-5 overflow-y-auto p-5"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="agent-name"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Agent Name
                  </label>
                  <input
                    id="agent-name"
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. GitHub Release Reviewer"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="agent-desc"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Short Description
                  </label>
                  <input
                    id="agent-desc"
                    type="text"
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Inspects GitHub repos and checks order SLAs"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="agent-instructions"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    System Instructions
                  </label>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                    {formInstructions.length.toLocaleString()} / 20,000 chars
                  </span>
                </div>
                <textarea
                  id="agent-instructions"
                  rows={10}
                  maxLength={20000}
                  value={formInstructions}
                  onChange={(e) => setFormInstructions(e.target.value)}
                  className="mt-1.5 min-h-[210px] w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-xs leading-relaxed text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="agent-provider"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    LLM Provider
                  </label>
                  <select
                    id="agent-provider"
                    value={formProviderId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setFormProviderId(nextId);
                      const prov = state.providers.find((p) => p.id === nextId);
                      if (prov) setFormModel(prov.defaultModel);
                    }}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  >
                    {enabledProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.kind === "live"
                          ? p.status === "ready"
                            ? " (Connected)"
                            : " (Needs Key)"
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="agent-model"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Model
                  </label>
                  <select
                    id="agent-model"
                    value={formModel}
                    onChange={(e) => setFormModel(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  >
                    {(formSelectedProvider?.models ?? [formModel]).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Platform Tools Selection */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Assign Platform Tools ({formToolIds.length} selected)
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {state.tools.map((tool) => {
                    const checked = formToolIds.includes(tool.id);
                    return (
                      <label
                        key={tool.id}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors ${
                          checked
                            ? "border-indigo-500 bg-indigo-500/10"
                            : "border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleToolSelection(tool.id)}
                          className="mt-0.5 accent-indigo-600"
                        />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[var(--text-primary)]">
                            {tool.name}
                          </div>
                          <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                            {tool.slug}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* MCP Capabilities Selection */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Assign MCP Capabilities ({formMcpTools.length} selected)
                  </span>
                  {discoveredMcpTools.length > 0 && (
                    <button
                      type="button"
                      onClick={selectReadOnlyGitHubPack}
                      className="text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      + Select Recommended Read-Only Pack
                    </button>
                  )}
                </div>

                {discoveredMcpTools.length === 0 ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 text-xs sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-[var(--text-muted)]">
                      Connect GitHub MCP Server first to attach discovered live
                      MCP tools.
                    </span>
                    <Link
                      href="/mcp-servers"
                      className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Connect MCP →
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
                      <input
                        type="text"
                        value={mcpFilter}
                        onChange={(e) => setMcpFilter(e.target.value)}
                        placeholder="Filter discovered MCP tools..."
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div className="grid max-h-44 gap-1.5 overflow-y-auto sm:grid-cols-2">
                      {filteredMcpChoices.map((m) => {
                        const checked = formMcpTools.includes(m.name);
                        return (
                          <label
                            key={m.name}
                            className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                              checked
                                ? "border-sky-500 bg-sky-500/10"
                                : "border-[var(--border-muted)] bg-[var(--bg-surface)]"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleMcpSelection(m.name)}
                              className="accent-indigo-600"
                            />
                            <span className="truncate font-mono text-[11px] text-[var(--text-primary)]">
                              {m.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={formEnabled}
                  onChange={(e) => setFormEnabled(e.target.checked)}
                  className="accent-indigo-600"
                />
                Enable this agent immediately
              </label>

              <div className="flex justify-end gap-2 border-t border-[var(--border-muted)] pt-4">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setBuilderOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  {editingAgentId ? "Save Changes" : "Create Agent"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
