"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Bot,
  Boxes,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Cpu,
  MessageSquare,
  Send,
  ShieldCheck,
  Terminal,
  Wrench,
} from "lucide-react";
import { ActivityDetailModal } from "@/components/ui/activity-detail-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { usePlatform } from "@/context/platform-context";
import type { ActivityEvent } from "@/types/platform";

const QUICK_PROMPTS = [
  "Check status of order ORD-1042",
  "Summarize connected MCP capabilities",
  "Compare Gemini and OpenRouter",
];

type ActivityFilter = "all" | "live" | "simulated";

export default function OverviewPage() {
  const router = useRouter();
  const { state } = usePlatform();
  const [quickPrompt, setQuickPrompt] = useState("");
  const [quickTarget, setQuickTarget] = useState("ollama");
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [selectedActivity, setSelectedActivity] =
    useState<ActivityEvent | null>(null);

  const activeProviders = state.providers.filter((p) => p.enabled).length;
  const quickReadyProviders = state.providers.filter(
    (p) => p.enabled && (p.kind === "simulated" || p.status === "ready")
  );
  const quickUnconfiguredLive = state.providers.filter(
    (p) => p.enabled && p.kind === "live" && p.status !== "ready"
  );
  const resolvedQuickTarget = quickReadyProviders.some(
    (p) => p.id === quickTarget
  )
    ? quickTarget
    : (quickReadyProviders.find((p) => p.id === "ollama")?.id ??
      quickReadyProviders.find((p) => p.id === "demo")?.id ??
      quickReadyProviders[0]?.id ??
      "demo");
  const activeAgents = state.agents.filter((a) => a.enabled).length;
  const connectedMcp = state.mcpServers.filter(
    (m) => m.status === "connected"
  ).length;
  const enabledTools = state.tools.filter((t) => t.enabled).length;
  const totalRequests = state.activities.length;

  const githubMcp = state.mcpServers.find((s) => s.isGenuineGitHub);

  const filteredActivities = state.activities.filter((act) => {
    if (activityFilter === "live") return !act.isSimulated;
    if (activityFilter === "simulated") return act.isSimulated;
    return true;
  });

  const stats = [
    {
      label: "Total AI Activity",
      value: totalRequests,
      hint: "Logged runs & baseline checks",
      icon: Activity,
      iconWrap:
        "bg-indigo-50 text-indigo-600 ring-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/25",
      href: "/monitoring",
    },
    {
      label: "Enabled Providers",
      value: `${activeProviders} / ${state.providers.length}`,
      hint: "Live & simulated gateways",
      icon: Cpu,
      iconWrap:
        "bg-sky-50 text-sky-600 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/25",
      href: "/providers",
    },
    {
      label: "Active Agents",
      value: `${activeAgents} / ${state.agents.length}`,
      hint: "Configured agent blueprints",
      icon: Bot,
      iconWrap:
        "bg-violet-50 text-violet-600 ring-violet-200/70 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/25",
      href: "/agents",
    },
    {
      label: "Connected MCP",
      value: `${connectedMcp} / ${state.mcpServers.length}`,
      hint: connectedMcp > 0 ? "Live handshake active" : "Ready to connect",
      icon: Boxes,
      iconWrap:
        connectedMcp > 0
          ? "bg-emerald-50 text-emerald-600 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/25"
          : "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
      href: "/mcp-servers",
    },
    {
      label: "Available Tools",
      value: `${enabledTools} / ${state.tools.length}`,
      hint: "Active platform tools",
      icon: Wrench,
      iconWrap:
        "bg-amber-50 text-amber-600 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/25",
      href: "/tools",
    },
  ];

  const handleLaunchPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (quickPrompt.trim()) {
      params.set("prompt", quickPrompt.trim());
    }
    params.set("provider", resolvedQuickTarget);
    router.push(`/playground?${params.toString()}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Overview"
        description="Unified control plane for model providers, agents, tools, and live MCP integration."
        badge={
          <Badge variant="success" dot>
            Workspace Active
          </Badge>
        }
        actions={
          <>
            <Link href="/mcp-servers">
              <Button variant="secondary" size="sm">
                <Boxes className="h-3.5 w-3.5 text-indigo-500" />
                Connect MCP
              </Button>
            </Link>
            <Link href="/playground">
              <Button variant="primary" size="sm">
                <MessageSquare className="h-3.5 w-3.5" />
                Open Playground
              </Button>
            </Link>
          </>
        }
      />

      {/* Quick Command Console */}
      <Card className="relative overflow-hidden border-indigo-500/25">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-500/60 to-transparent"
        />
        <CardContent className="p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                <Terminal className="h-3.5 w-3.5" />
                Quick Command Console
              </div>
              <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                Ask a model or launch an AI workflow
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Pick a target runtime, enter a prompt, and open directly inside
                Playground.
              </p>
            </div>

            <form
              onSubmit={handleLaunchPrompt}
              className="flex w-full max-w-2xl flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1.5 focus-within:border-indigo-500/60 focus-within:ring-2 focus-within:ring-indigo-500/20 sm:flex-row sm:items-center"
            >
              <select
                value={resolvedQuickTarget}
                onChange={(e) => setQuickTarget(e.target.value)}
                aria-label="Select target provider"
                className="max-w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none sm:max-w-[230px]"
              >
                {quickReadyProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.kind === "live" ? " (Connected)" : ""}
                  </option>
                ))}
                {quickUnconfiguredLive.map((p) => (
                  <option key={p.id} value={p.id} disabled>
                    {p.name} (Needs API Key)
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="Ask a question or test order lookup (e.g. ORD-1042)..."
                aria-label="Quick launch prompt"
                className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <Button type="submit" size="sm" variant="primary">
                <Send className="h-3.5 w-3.5" />
                Run
              </Button>
            </form>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-[var(--text-muted)]">
              Try sample:
            </span>
            {QUICK_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setQuickPrompt(sample)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-indigo-500/40 hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-300"
              >
                {sample}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Key Metrics */}
      <section
        aria-label="Platform metrics"
        className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5"
      >
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.label} href={stat.href} className="group block">
              <Card className="h-full transition-all duration-150 group-hover:-translate-y-0.5 group-hover:border-indigo-500/40 group-hover:shadow-md">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--text-muted)]">
                      {stat.label}
                    </span>
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-lg ring-1 ${stat.iconWrap}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div className="mt-3 text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                    {stat.value}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>{stat.hint}</span>
                    <ChevronRight className="h-3.5 w-3.5 opacity-50 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-500 group-hover:opacity-100" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </section>

      {/* Main Two-Column Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Connection Health & Agents (7 cols) */}
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <Card className="min-w-0 overflow-hidden">
            <CardHeader className="flex-wrap gap-2">
              <div className="min-w-0">
                <CardTitle>Connection & Capability Status</CardTitle>
                <CardDescription>
                  Live MCP & API providers alongside clearly labeled simulated
                  gateways
                </CardDescription>
              </div>
              <Link
                href="/mcp-servers"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
              >
                Manage MCP
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-muted)] p-0">
              {/* Genuine GitHub MCP row */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-500/[0.04] px-4 py-3.5 sm:flex-nowrap sm:px-5">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs ring-1 ring-white/10 dark:bg-indigo-600">
                    <Boxes className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {githubMcp?.name ?? "GitHub MCP Server"}
                      </span>
                      <Badge variant="info">Genuine MCP</Badge>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                      {githubMcp?.endpoint ??
                        "https://api.githubcopilot.com/mcp/"}
                    </p>
                  </div>
                </div>
                <Badge
                  dot
                  variant={
                    githubMcp?.status === "connected"
                      ? "success"
                      : githubMcp?.status === "error"
                        ? "error"
                        : "neutral"
                  }
                >
                  {githubMcp?.status === "connected"
                    ? `Connected (${githubMcp.discoveredTools.length} tools)`
                    : githubMcp?.status === "error"
                      ? "Error"
                      : "Disconnected"}
                </Badge>
              </div>

              {/* Providers summary rows */}
              {state.providers.slice(0, 4).map((provider) => (
                <div
                  key={provider.id}
                  className="flex items-center justify-between gap-4 px-5 py-3 transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                      <Cpu className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[var(--text-primary)]">
                          {provider.name}
                        </span>
                        {provider.kind === "simulated" && (
                          <Badge variant="simulated">Simulated</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                        Default:{" "}
                        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                          {provider.defaultModel}
                        </span>
                      </p>
                    </div>
                  </div>
                  <Badge
                    dot
                    variant={
                      !provider.enabled
                        ? "neutral"
                        : provider.status === "ready"
                          ? "success"
                          : provider.kind === "simulated"
                            ? "simulated"
                            : "warning"
                    }
                  >
                    {!provider.enabled
                      ? "Disabled"
                      : provider.status === "ready"
                        ? "Configured"
                        : provider.kind === "simulated"
                          ? "Simulated Ready"
                          : "Needs API Key"}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="min-w-0 overflow-hidden">
            <CardHeader className="flex-wrap gap-2">
              <div className="min-w-0">
                <CardTitle>Configured AI Agents</CardTitle>
                <CardDescription>
                  Modular blueprints combining models, instructions, tools &
                  MCP capabilities
                </CardDescription>
              </div>
              <Link
                href="/agents"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
              >
                Manage Agents
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardHeader>
            <CardContent className="grid min-w-0 gap-3 p-4 sm:grid-cols-2">
              {state.agents.map((agent) => (
                <Link
                  key={agent.id}
                  href="/agents"
                  className="flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 transition-colors hover:border-indigo-500/35 hover:bg-[var(--bg-hover)]"
                >
                  <div className="min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 ring-1 ring-indigo-500/25 dark:text-indigo-300">
                          <Bot className="h-4 w-4" />
                        </div>
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {agent.name}
                        </span>
                      </div>
                      <Badge
                        dot
                        variant={agent.enabled ? "success" : "neutral"}
                      >
                        {agent.enabled ? "Active" : "Paused"}
                      </Badge>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
                      {agent.description}
                    </p>
                  </div>

                  <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-[var(--border-muted)] pt-3 text-[11px] text-[var(--text-secondary)]">
                    <span className="max-w-full truncate rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono">
                      {agent.providerId}/{agent.model}
                    </span>
                    <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5">
                      {agent.assignedToolIds.length} tools
                    </span>
                    <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5">
                      {agent.assignedMcpTools.length} MCP
                    </span>
                  </div>
                </Link>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Right: Activity Timeline + Workspace Readiness (5 cols) */}
        <div className="min-w-0 space-y-6 lg:col-span-5">
          <Card>
            <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center">
              <div>
                <CardTitle>Recent Activity</CardTitle>
                <CardDescription>
                  Filter live runs vs. simulated baseline telemetry
                </CardDescription>
              </div>
              <div
                role="group"
                aria-label="Filter activity"
                className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
              >
                {(["all", "live", "simulated"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActivityFilter(tab)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium capitalize transition-colors ${
                      activityFilter === tab
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="p-5">
              {filteredActivities.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                  No live executions recorded yet. Run a prompt in Playground or
                  connect GitHub MCP to see live traces here.
                </div>
              ) : (
                <div className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[7px] before:w-px before:bg-[var(--border-subtle)]">
                  {filteredActivities.slice(0, 5).map((act) => (
                    <div
                      key={act.id}
                      onClick={() => setSelectedActivity(act)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedActivity(act);
                        }
                      }}
                      className="relative cursor-pointer rounded-lg py-1.5 pr-2 pl-6 transition-colors hover:bg-[var(--bg-hover)]"
                    >
                      <span
                        className={`absolute top-3 left-0 h-3.5 w-3.5 rounded-full border-2 border-[var(--bg-surface)] ring-1 ${
                          act.status === "success"
                            ? "bg-emerald-500 ring-emerald-500/30"
                            : act.status === "error"
                              ? "bg-rose-500 ring-rose-500/30"
                              : "bg-violet-500 ring-violet-500/30"
                        }`}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {act.title}
                        </span>
                        <Badge
                          variant={
                            act.status === "success"
                              ? "success"
                              : act.status === "error"
                                ? "error"
                                : "simulated"
                          }
                        >
                          {act.isSimulated ? "Simulated" : act.status}
                        </Badge>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                        {act.detail}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10px] text-[var(--text-muted)]">
                        <div className="flex items-center gap-2">
                          <span>{act.type.toUpperCase()}</span>
                          {act.latencyMs !== undefined && (
                            <span>• {act.latencyMs}ms</span>
                          )}
                          {act.tokensUsed !== undefined && (
                            <span>• {act.tokensUsed} tok</span>
                          )}
                        </div>
                        <span className="font-sans font-medium text-indigo-600 dark:text-indigo-400">
                          Inspect →
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Workspace Readiness & Guardrails</CardTitle>
                <CardDescription>
                  Active policy thresholds and platform status
                </CardDescription>
              </div>
              <Link
                href="/settings"
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
              >
                Settings
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5 p-4">
              <div className="flex items-center justify-between rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    Local State Persistence
                  </span>
                </div>
                <Badge variant="success">Active</Badge>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    {enabledTools} Platform Tools Enabled
                  </span>
                </div>
                <Link
                  href="/tools"
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
                >
                  Inspect
                </Link>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  {connectedMcp > 0 ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <CircleDashed className="h-4 w-4 text-amber-500" />
                  )}
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    GitHub MCP Handshake
                  </span>
                </div>
                <Link
                  href="/mcp-servers"
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
                >
                  {connectedMcp > 0 ? "Connected" : "Connect"}
                </Link>
              </div>

              <div className="rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                    <ShieldCheck className="h-3.5 w-3.5 text-indigo-500" />
                    Token Budget & Rate Policy
                  </span>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    {state.security.defaultMaxOutputTokens} tok ·{" "}
                    {state.security.maxRequestsPerMinute} req/m
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                  <div className="h-full w-1/4 rounded-full bg-indigo-500" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
      <ActivityDetailModal
        event={selectedActivity}
        onClose={() => setSelectedActivity(null)}
      />
    </div>
  );
}
