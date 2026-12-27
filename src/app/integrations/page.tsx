"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Boxes,
  Check,
  FileText,
  FolderOpen,
  GitBranch,
  KanbanSquare,
  MessageSquare,
  Plug,
  Plus,
  Search,
  ShieldCheck,
  X,
  type LucideIcon,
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
import { PageHeader } from "@/components/ui/page-header";
import { usePlatform } from "@/context/platform-context";
import { getRoleCapabilities } from "@/lib/auth-accounts";
import type { IntegrationItem } from "@/types/platform";

interface IntegrationMeta {
  icon: LucideIcon;
  iconBg: string;
  domains: string[];
  scopes: string[];
  defaultWorkspace: string;
}

const INTEGRATION_META: Record<string, IntegrationMeta> = {
  "int-github": {
    icon: GitBranch,
    iconBg: "bg-slate-900 text-white dark:bg-slate-800",
    domains: ["github.com", "api.github.com"],
    scopes: ["repo:status", "read:user", "webhook:read"],
    defaultWorkspace: "ainza78692-design (Simulated OAuth)",
  },
  "int-slack": {
    icon: MessageSquare,
    iconBg: "bg-emerald-600 text-white",
    domains: ["slack.com", "api.slack.com"],
    scopes: ["channels:read", "chat:write", "incoming-webhook"],
    defaultWorkspace: "#ai-platform-alerts",
  },
  "int-gdrive": {
    icon: FolderOpen,
    iconBg: "bg-sky-600 text-white",
    domains: ["drive.google.com", "www.googleapis.com"],
    scopes: ["drive.readonly", "drive.metadata.readonly"],
    defaultWorkspace: "Shared Engineering Docs",
  },
  "int-notion": {
    icon: FileText,
    iconBg: "bg-zinc-800 text-white",
    domains: ["notion.so", "api.notion.com"],
    scopes: ["read_content", "read_comments"],
    defaultWorkspace: "Engineering Hub",
  },
  "int-jira": {
    icon: KanbanSquare,
    iconBg: "bg-blue-600 text-white",
    domains: ["atlassian.net", "api.atlassian.com"],
    scopes: ["read:jira-work", "write:jira-work"],
    defaultWorkspace: "OPS-BOARD",
  },
};

type ModalTab = "overview" | "account" | "permissions";
type StatusFilter = "all" | "connected" | "disconnected";

export default function IntegrationsPage() {
  const { state, setState, addActivity } = usePlatform();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalTab, setModalTab] = useState<ModalTab>("overview");
  const [workspaceInput, setWorkspaceInput] = useState("");

  const githubMcp = state.mcpServers.find((s) => s.isGenuineGitHub);
  const connectedCount = state.integrations.filter(
    (i) => i.status === "connected"
  ).length;
  const canManageIntegrations = getRoleCapabilities(
    state.security.activeRole
  ).canManageInfrastructure;

  const filteredIntegrations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.integrations.filter((item) => {
      if (filter !== "all" && item.status !== filter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [state.integrations, filter, search]);

  const selectedItem = useMemo(
    () => state.integrations.find((i) => i.id === selectedId) ?? null,
    [state.integrations, selectedId]
  );

  const openModal = (item: IntegrationItem, initialTab: ModalTab = "overview") => {
    const meta = INTEGRATION_META[item.id];
    setSelectedId(item.id);
    setModalTab(initialTab);
    setWorkspaceInput(item.workspaceLabel || meta?.defaultWorkspace || "");
  };

  const toggleIntegration = (item: IntegrationItem, customLabel?: string) => {
    const nextStatus =
      item.status === "connected" ? "disconnected" : "connected";
    const meta = INTEGRATION_META[item.id];
    const nextLabel =
      nextStatus === "connected"
        ? customLabel?.trim() || item.workspaceLabel || meta?.defaultWorkspace
        : item.workspaceLabel;

    setState((prev) => ({
      ...prev,
      integrations: prev.integrations.map((i) =>
        i.id === item.id
          ? {
              ...i,
              status: nextStatus,
              workspaceLabel: nextLabel,
            }
          : i
      ),
    }));

    addActivity({
      type: "system",
      title: `Integration ${nextStatus}: ${item.name}`,
      detail:
        nextStatus === "connected"
          ? `Simulated workspace link active (${nextLabel ?? "Default"})`
          : "Simulated integration disconnected.",
      status: "simulated",
      isSimulated: true,
    });
  };

  const saveWorkspaceLabel = (item: IntegrationItem) => {
    setState((prev) => ({
      ...prev,
      integrations: prev.integrations.map((i) =>
        i.id === item.id ? { ...i, workspaceLabel: workspaceInput.trim() } : i
      ),
    }));
  };

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Integrations"
        description="Connect simulated third-party SaaS apps (Slack, Google Drive, Notion, Jira, GitHub App)."
        badge={
          <Badge variant="simulated" dot>
            {connectedCount} / {state.integrations.length} Connected (Simulated)
          </Badge>
        }
        actions={
          <Link href="/mcp-servers">
            <Button variant="secondary" size="sm">
              <Boxes className="h-3.5 w-3.5 text-indigo-500" />
              Live GitHub MCP
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        }
      />

      {/* Distinction Strip: Live GitHub MCP vs Simulated App Cards */}
      <div className="flex flex-col gap-3 rounded-xl border border-indigo-500/25 bg-[var(--bg-surface)] px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Boxes className="h-3.5 w-3.5" />
          </div>
          <div>
            <span className="font-semibold text-[var(--text-primary)]">
              Live GitHub MCP vs. Simulated App Integrations:
            </span>{" "}
            <span className="text-[var(--text-muted)]">
              The cards below simulate SaaS OAuth apps. For real GitHub tool
              execution over MCP, use{" "}
              <Link
                href="/mcp-servers"
                className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                MCP Servers
              </Link>
              .
            </span>
          </div>
        </div>
        <Badge
          dot
          variant={githubMcp?.status === "connected" ? "success" : "neutral"}
        >
          GitHub MCP:{" "}
          {githubMcp?.status === "connected"
            ? `Connected (${githubMcp.discoveredTools.length} tools)`
            : "Disconnected"}
        </Badge>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
          {(["all", "connected", "disconnected"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                filter === tab
                  ? "bg-indigo-600 text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search integrations..."
            aria-label="Search integrations"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Unified Balanced Integrations Grid */}
      {filteredIntegrations.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-xs text-[var(--text-muted)]">
            No integrations match your current filter.
          </CardContent>
        </Card>
      ) : (
        <div className="grid min-w-0 gap-3.5 md:grid-cols-2">
          {filteredIntegrations.map((item) => {
            const meta = INTEGRATION_META[item.id] ?? {
              icon: Plug,
              iconBg: "bg-indigo-600 text-white",
              domains: [],
              scopes: [],
              defaultWorkspace: "Default",
            };
            const Icon = meta.icon;
            const isConnected = item.status === "connected";

            return (
              <div
                key={item.id}
                onClick={() => openModal(item, "overview")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openModal(item, "overview");
                  }
                }}
                className="flex min-w-0 cursor-pointer select-none items-center justify-between gap-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-all hover:border-indigo-500/40 hover:shadow-xs"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.iconBg}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {item.name}
                      </span>
                      <Badge variant="simulated">Simulated</Badge>
                      <Badge variant="neutral">{item.category}</Badge>
                    </div>
                    <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                      {item.description}
                    </p>
                    {isConnected && item.workspaceLabel && (
                      <p className="mt-1 truncate font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                        Target: {item.workspaceLabel}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openModal(item, "account");
                  }}
                  aria-label={
                    isConnected
                      ? `Manage ${item.name}`
                      : `Connect ${item.name}`
                  }
                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    isConnected
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-300"
                  }`}
                >
                  {isConnected ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Added
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Tabbed Detail Modal (Overview | Account | Permissions) */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <Card className="max-h-[90vh] w-full max-w-xl overflow-y-auto shadow-2xl">
            <CardHeader>
              <div className="flex items-center gap-3">
                {(() => {
                  const meta = INTEGRATION_META[selectedItem.id];
                  const Icon = meta?.icon ?? Plug;
                  return (
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        meta?.iconBg ?? "bg-indigo-600 text-white"
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                  );
                })()}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{selectedItem.name}</CardTitle>
                    <Badge variant="simulated">Simulated App</Badge>
                    <Badge
                      dot
                      variant={
                        selectedItem.status === "connected"
                          ? "success"
                          : "neutral"
                      }
                    >
                      {selectedItem.status === "connected"
                        ? "Connected"
                        : "Disconnected"}
                    </Badge>
                  </div>
                  <CardDescription>{selectedItem.description}</CardDescription>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                aria-label="Close integration details"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>

            {/* Tabs */}
            <div className="flex gap-1 border-b border-[var(--border-muted)] px-5 pt-2">
              {(["overview", "account", "permissions"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setModalTab(tab)}
                  className={`border-b-2 px-3 py-2 text-xs font-medium capitalize transition-colors ${
                    modalTab === tab
                      ? "border-indigo-500 text-indigo-600 dark:text-indigo-400"
                      : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <CardContent className="space-y-4">
              {modalTab === "overview" && (
                <div className="space-y-4 text-xs">
                  <p className="leading-relaxed text-[var(--text-secondary)]">
                    {selectedItem.description}
                  </p>
                  {selectedItem.note && (
                    <div className="rounded-lg border border-indigo-500/25 bg-indigo-500/5 p-3 text-[var(--text-primary)]">
                      {selectedItem.note}{" "}
                      <Link
                        href="/mcp-servers"
                        className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        Go to MCP Servers →
                      </Link>
                    </div>
                  )}
                  <div className="rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-3">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Category:
                    </span>{" "}
                    <span className="text-[var(--text-muted)]">
                      {selectedItem.category}
                    </span>
                  </div>
                </div>
              )}

              {modalTab === "account" && (
                <div className="space-y-4 text-xs">
                  <div>
                    <label
                      htmlFor="int-workspace-label"
                      className="block font-medium text-[var(--text-secondary)]"
                    >
                      Workspace / Channel Target
                    </label>
                      <div className="mt-1.5 flex gap-2">
                        <input
                          id="int-workspace-label"
                          type="text"
                          disabled={!canManageIntegrations}
                          value={workspaceInput}
                          onChange={(e) => setWorkspaceInput(e.target.value)}
                          className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none disabled:opacity-60"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!canManageIntegrations}
                          onClick={() => saveWorkspaceLabel(selectedItem)}
                        >
                          Save Label
                        </Button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5">
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          {selectedItem.status === "connected"
                            ? "Simulated OAuth Connection Active"
                            : "Ready to Authorize (Simulated)"}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {!canManageIntegrations
                            ? "Platform Admin role required to connect or disconnect apps."
                            : selectedItem.status === "connected"
                              ? `Connected target: ${workspaceInput || "Default"}`
                              : "Simulates OAuth authorization without leaving the demo."}
                        </div>
                      </div>
                      <Button
                        variant={
                          selectedItem.status === "connected"
                            ? "secondary"
                            : "primary"
                        }
                        size="sm"
                        disabled={!canManageIntegrations}
                        onClick={() =>
                          toggleIntegration(selectedItem, workspaceInput)
                        }
                      >
                        {selectedItem.status === "connected"
                          ? "Disconnect"
                          : "Connect"}
                      </Button>
                    </div>
                </div>
              )}

              {modalTab === "permissions" && (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center gap-2 font-medium text-[var(--text-secondary)]">
                    <ShieldCheck className="h-4 w-4 text-indigo-500" />
                    Declared Domains & OAuth Scopes (Simulated Preview)
                  </div>
                  <div className="rounded-xl border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-3.5 space-y-2.5">
                    <div>
                      <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                        Domains:
                      </span>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {(INTEGRATION_META[selectedItem.id]?.domains ?? []).map(
                          (d) => (
                            <span
                              key={d}
                              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]"
                            >
                              {d}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                        Scopes:
                      </span>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {(INTEGRATION_META[selectedItem.id]?.scopes ?? []).map(
                          (s) => (
                            <span
                              key={s}
                              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-indigo-600 dark:text-indigo-400"
                            >
                              {s}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
