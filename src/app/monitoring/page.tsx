"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Cpu,
  Download,
  Search,
  Trash2,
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
import { getRoleCapabilities } from "@/lib/auth-accounts";
import type { ActivityEvent } from "@/types/platform";

type OriginFilter = "all" | "live" | "simulated";
type TypeFilter = "all" | ActivityEvent["type"];

export default function MonitoringPage() {
  const { state, setState } = usePlatform();
  const [originFilter, setOriginFilter] = useState<OriginFilter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<ActivityEvent | null>(
    null
  );
  const canClearLogs = getRoleCapabilities(
    state.security.activeRole
  ).canManageInfrastructure;

  const metrics = useMemo(() => {
    const events = state.activities;
    const liveCount = events.filter((e) => !e.isSimulated).length;
    const simulatedCount = events.filter((e) => e.isSimulated).length;
    const errorCount = events.filter((e) => e.status === "error").length;
    const totalTokens = events.reduce((sum, e) => sum + (e.tokensUsed ?? 0), 0);
    const timed = events.filter((e) => typeof e.latencyMs === "number");
    const avgLatencyMs =
      timed.length > 0
        ? Math.round(
            timed.reduce((sum, e) => sum + (e.latencyMs ?? 0), 0) / timed.length
          )
        : 0;

    return {
      total: events.length,
      liveCount,
      simulatedCount,
      errorCount,
      totalTokens,
      avgLatencyMs,
    };
  }, [state.activities]);

  const typeCounts = useMemo(() => {
    const counts: Record<ActivityEvent["type"], number> = {
      playground: 0,
      agent: 0,
      tool: 0,
      mcp: 0,
      system: 0,
    };
    for (const ev of state.activities) {
      counts[ev.type] = (counts[ev.type] ?? 0) + 1;
    }
    return counts;
  }, [state.activities]);

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.activities.filter((ev) => {
      if (originFilter === "live" && ev.isSimulated) return false;
      if (originFilter === "simulated" && !ev.isSimulated) return false;
      if (typeFilter !== "all" && ev.type !== typeFilter) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.detail.toLowerCase().includes(q) ||
        (ev.provider ?? "").toLowerCase().includes(q) ||
        (ev.model ?? "").toLowerCase().includes(q)
      );
    });
  }, [state.activities, originFilter, typeFilter, search]);

  const githubMcp = state.mcpServers.find((s) => s.isGenuineGitHub);

  const exportLogsJson = () => {
    const blob = new Blob([JSON.stringify(filteredEvents, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "aether-ai-activity-logs.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearNonSeedLogs = () => {
    setState((prev) => ({
      ...prev,
      activities: [],
    }));
  };

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Monitoring & Observability"
        description="Real execution telemetry from Playground, Agents, Tools, and GitHub MCP alongside clearly labeled simulated baseline events."
        badge={
          <Badge variant="brand" dot>
            {metrics.liveCount} Live · {metrics.simulatedCount} Simulated
          </Badge>
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={exportLogsJson}
              disabled={filteredEvents.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </Button>
            {canClearLogs && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearNonSeedLogs}
                disabled={state.activities.length === 0}
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                Clear Logs
              </Button>
            )}
          </>
        }
      />

      {/* Top KPI Strip */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Total Logged Events</span>
              <Activity className="h-4 w-4 text-indigo-500" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {metrics.total}
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-muted)]">
              {metrics.liveCount} live • {metrics.simulatedCount} simulated
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Total Tokens Tracked</span>
              <Cpu className="h-4 w-4 text-sky-500" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {metrics.totalTokens.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-muted)]">
              Across Playground & Agent runs
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Average Latency</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {metrics.avgLatencyMs}ms
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-muted)]">
              {metrics.errorCount} error event
              {metrics.errorCount === 1 ? "" : "s"} recorded
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>GitHub MCP Health</span>
              <Boxes className="h-4 w-4 text-indigo-500" />
            </div>
            <div className="mt-2 flex items-center gap-2">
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
                    ? "Connection Error"
                    : "Disconnected"}
              </Badge>
            </div>
            <div className="mt-2 text-[11px]">
              <Link
                href="/mcp-servers"
                className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Inspect MCP Server →
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Distribution Breakdown */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Activity Breakdown by Module</CardTitle>
            <CardDescription>
              Real-time share of executions across platform modules
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-5">
          {(["playground", "agent", "tool", "mcp", "system"] as const).map(
            (key) => {
              const count = typeCounts[key];
              const pct =
                metrics.total > 0
                  ? Math.round((count / metrics.total) * 100)
                  : 0;
              return (
                <div
                  key={key}
                  className="rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold uppercase text-[var(--text-primary)]">
                      {key}
                    </span>
                    <span className="font-mono text-[var(--text-muted)]">
                      {count}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className="h-full rounded-full bg-indigo-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-[var(--text-muted)]">
                    {pct}% of events
                  </div>
                </div>
              );
            }
          )}
        </CardContent>
      </Card>

      {/* Filterable Execution Logs */}
      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center">
          <div>
            <CardTitle>Execution & Audit Stream</CardTitle>
            <CardDescription>
              Click any row to inspect the full task, input prompt, and response
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5 text-xs">
              {(["all", "live", "simulated"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setOriginFilter(tab)}
                  className={`rounded-md px-2.5 py-1 font-medium capitalize ${
                    originFilter === tab
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
              aria-label="Filter by module type"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Types</option>
              <option value="playground">Playground</option>
              <option value="agent">Agent</option>
              <option value="tool">Tool</option>
              <option value="mcp">MCP</option>
              <option value="system">System</option>
            </select>

            <div className="relative w-full sm:w-44">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search logs..."
                aria-label="Search logs"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] py-1 pr-3 pl-8 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="min-w-0 p-0">
          {filteredEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)]">
              No execution logs match the current filter.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-muted)] bg-[var(--bg-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3">Event</th>
                    <th className="px-5 py-3">Runtime / Model</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Tokens / Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-muted)]">
                  {filteredEvents.map((ev) => (
                    <tr
                      key={ev.id}
                      onClick={() => setSelectedEvent(ev)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedEvent(ev);
                        }
                      }}
                      className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                    >
                      <td className="px-5 py-3 font-mono text-[11px] uppercase text-[var(--text-muted)]">
                        {ev.type}
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {ev.title}
                        </div>
                        <div className="mt-0.5 max-w-md truncate text-[11px] text-[var(--text-muted)]">
                          {ev.detail}
                        </div>
                      </td>
                      <td className="px-5 py-3 font-mono text-[11px] text-[var(--text-secondary)]">
                        {ev.provider || ev.model
                          ? `${ev.provider ?? ""}${
                              ev.model ? ` / ${ev.model}` : ""
                            }`
                          : "Platform"}
                      </td>
                      <td className="px-5 py-3">
                        <Badge
                          dot
                          variant={
                            ev.isSimulated
                              ? "simulated"
                              : ev.status === "success"
                                ? "success"
                                : "error"
                          }
                        >
                          {ev.isSimulated
                            ? "Simulated"
                            : ev.status === "success"
                              ? "Live Success"
                              : "Error"}
                        </Badge>
                        {ev.status === "error" && (
                          <AlertTriangle className="ml-1.5 inline h-3 w-3 text-rose-500" />
                        )}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-[11px] text-[var(--text-muted)]">
                        <div>
                          {ev.tokensUsed !== undefined
                            ? `${ev.tokensUsed} tok`
                            : "—"}
                          {ev.latencyMs !== undefined
                            ? ` • ${ev.latencyMs}ms`
                            : ""}
                        </div>
                        <div className="mt-0.5 font-sans text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                          View details →
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <ActivityDetailModal
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
      />
    </div>
  );
}
