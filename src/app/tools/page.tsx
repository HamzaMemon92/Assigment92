"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bot,
  CheckCircle2,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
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
import { NumericInput } from "@/components/ui/numeric-input";
import { PageHeader } from "@/components/ui/page-header";
import { usePlatform } from "@/context/platform-context";
import { getRoleCapabilities } from "@/lib/auth-accounts";
import { PREDEFINED_TOOL_ENGINES } from "@/lib/tools-engine";
import type { PlatformTool } from "@/types/platform";

type CategoryFilter = "all" | PlatformTool["category"];

interface ToolRunResponse {
  ok: boolean;
  slug: string;
  output?: Record<string, unknown>;
  error?: string;
  latencyMs: number;
}

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: "All Tools",
  business: "Business Ops",
  developer: "Developer",
  math: "Math",
  utility: "Utility",
};

const QUICK_SAMPLE_INPUTS: Record<string, Array<{ label: string; json: string }>> = {
  order_status: [
    { label: "ORD-1089 (Tirupati)", json: '{"orderId": "ORD-1089"}' },
    { label: "ORD-1042 (Delhivery)", json: '{"orderId": "ORD-1042"}' },
    { label: "ORD-2015 (Dubai AED)", json: '{"orderId": "ORD-2015"}' },
    { label: "All Orders", json: '{"orderId": "ALL"}' },
  ],
  ticket_lookup: [
    { label: "TKT-501", json: '{"ticketId": "TKT-501"}' },
    { label: "High Priority", json: '{"priority": "high"}' },
    { label: "Open Tickets", json: '{"status": "open"}' },
  ],
  datetime_sla: [
    {
      label: "India (IST +3d)",
      json: '{"date": "now", "timezone": "Asia/Kolkata", "businessDays": 3}',
    },
    {
      label: "Dubai (GST +2d)",
      json: '{"date": "now", "timezone": "Asia/Dubai", "businessDays": 2}',
    },
  ],
  web_search: [
    { label: "Mumbai", json: '{"query": "Mumbai"}' },
    { label: "Dubai", json: '{"query": "Dubai"}' },
    {
      label: "Model Context Protocol",
      json: '{"query": "Model Context Protocol"}',
    },
  ],
};

export default function ToolsPage() {
  const { state, setState, addActivity } = usePlatform();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [selectedToolId, setSelectedToolId] = useState<string>(
    state.tools[0]?.id ?? "tool-calculator"
  );
  const [testInputMap, setTestInputMap] = useState<Record<string, string>>({});
  const [rawLogMap, setRawLogMap] = useState<Record<string, string>>({});
  const [logInputMode, setLogInputMode] = useState<"raw" | "json">("raw");
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<ToolRunResponse | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);

  // Add Tool Config modal state (always bound to a safe predefined engine)
  const [newToolName, setNewToolName] = useState("");
  const [newToolDesc, setNewToolDesc] = useState("");
  const [newToolEngineSlug, setNewToolEngineSlug] = useState("calculator");

  const canBuildTools = getRoleCapabilities(
    state.security.activeRole
  ).canBuildAgentsAndTools;

  const filteredTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.tools.filter((tool) => {
      if (category !== "all" && tool.category !== category) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.slug.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q)
      );
    });
  }, [state.tools, category, search]);

  const selectedTool = useMemo(
    () =>
      state.tools.find((t) => t.id === selectedToolId) ?? state.tools[0] ?? null,
    [state.tools, selectedToolId]
  );

  const activeInputText = selectedTool
    ? (testInputMap[selectedTool.id] ?? selectedTool.sampleInput)
    : "{}";

  const isRawLogMode =
    selectedTool?.slug === "log_extractor" && logInputMode === "raw";

  const activeRawLogText = selectedTool
    ? (rawLogMap[selectedTool.id] ??
      "2026-12-27T09:12Z ERROR HTTP 502 from 10.24.8.15 for ORD-1042 user ops@aether.in")
    : "";

  const enabledCount = state.tools.filter((t) => t.enabled).length;

  const toggleToolEnabled = (toolId: string) => {
    setState((prev) => ({
      ...prev,
      tools: prev.tools.map((t) =>
        t.id === toolId ? { ...t, enabled: !t.enabled } : t
      ),
    }));
  };

  const updateToolConfigValue = (
    toolId: string,
    key: string,
    value: string | number | boolean
  ) => {
    setState((prev) => ({
      ...prev,
      tools: prev.tools.map((t) =>
        t.id === toolId
          ? { ...t, config: { ...t.config, [key]: value } }
          : t
      ),
    }));
  };

  const handleSelectTool = (tool: PlatformTool) => {
    setSelectedToolId(tool.id);
    setRunResult(null);
  };

  const handleRunTool = async () => {
    if (!selectedTool || running) return;
    setRunResult(null);

    if (!selectedTool.enabled) {
      setRunResult({
        ok: false,
        slug: selectedTool.slug,
        error: "This tool is currently disabled. Enable it to execute.",
        latencyMs: 0,
      });
      return;
    }

    let parsedInput: Record<string, unknown>;
    let activityDetailText = activeInputText;
    if (isRawLogMode) {
      parsedInput = { logText: activeRawLogText };
      activityDetailText = activeRawLogText;
    } else {
      try {
        const parsed = JSON.parse(activeInputText) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Input must be a JSON object.");
        }
        parsedInput = parsed as Record<string, unknown>;
      } catch (err) {
        setRunResult({
          ok: false,
          slug: selectedTool.slug,
          error:
            err instanceof Error
              ? `Invalid JSON input: ${err.message}`
              : "Invalid JSON input.",
          latencyMs: 0,
        });
        return;
      }
    }

    setRunning(true);
    try {
      const res = await fetch("/api/tools/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: selectedTool.slug,
          input: parsedInput,
          config: selectedTool.config,
        }),
      });
      const result = (await res.json()) as ToolRunResponse;
      setRunResult(result);

      addActivity({
        type: "tool",
        title: `Tool executed: ${selectedTool.name}`,
        detail: result.ok
          ? `Input ${activityDetailText.slice(0, 70)}`
          : result.error || "Execution failed",
        inputPreview: activityDetailText,
        outputPreview: JSON.stringify(
          result.ok ? result.output : { error: result.error },
          null,
          2
        ),
        href: "/tools",
        status: result.ok ? "success" : "error",
        latencyMs: result.latencyMs,
        isSimulated: false,
      });
    } catch {
      setRunResult({
        ok: false,
        slug: selectedTool.slug,
        error: "Network error reaching tool execution endpoint.",
        latencyMs: 0,
      });
    } finally {
      setRunning(false);
    }
  };

  const handleAddToolConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newToolName.trim();
    const engine = PREDEFINED_TOOL_ENGINES.find(
      (eng) => eng.slug === newToolEngineSlug
    );
    if (!cleanName || !engine) return;

    const newTool: PlatformTool = {
      id: `tool-custom-${Date.now().toString(36)}`,
      slug: engine.slug,
      name: cleanName,
      description:
        newToolDesc.trim() ||
        `Configured preset powered by the ${engine.label} engine.`,
      category: engine.category,
      enabled: true,
      isBuiltIn: false,
      config: {},
      sampleInput: engine.defaultInput,
      inputSchemaHint: engine.schemaHint,
    };

    setState((prev) => ({
      ...prev,
      tools: [...prev.tools, newTool],
    }));
    setSelectedToolId(newTool.id);
    setRunResult(null);
    setNewToolName("");
    setNewToolDesc("");
    setAddModalOpen(false);
  };

  const handleDeleteCustomTool = (toolId: string) => {
    setState((prev) => ({
      ...prev,
      tools: prev.tools.filter((t) => t.id !== toolId),
    }));
    if (selectedToolId === toolId) {
      setSelectedToolId(state.tools[0]?.id ?? "");
      setRunResult(null);
    }
  };

  const getAgentsUsingTool = (toolId: string) =>
    state.agents.filter((a) => a.assignedToolIds.includes(toolId));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tools Registry"
        description="Inspect, configure, enable/disable, and run safe platform tools that agents can invoke."
        badge={
          <Badge variant="brand" dot>
            {enabledCount} / {state.tools.length} Active
          </Badge>
        }
        actions={
          <>
            <Link href="/agents">
              <Button variant="secondary" size="sm">
                <Bot className="h-3.5 w-3.5" />
                Assign in Agents
              </Button>
            </Link>
            {canBuildTools ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setAddModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Tool Config
              </Button>
            ) : (
              <Badge variant="neutral">Viewer · Run Tools Only</Badge>
            )}
          </>
        }
      />

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(CATEGORY_LABELS) as CategoryFilter[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                category === cat
                  ? "border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tools..."
            aria-label="Search tools"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Main Split Grid: Tool Catalog (7 cols) + Live Test Runner (5 cols) */}
      <div className="grid min-w-0 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left: Scrollable Tools List */}
        <div className="grid min-w-0 gap-3 self-start sm:grid-cols-2 lg:col-span-7">
          {filteredTools.map((tool) => {
            const isSelected = selectedTool?.id === tool.id;
            const assignedAgents = getAgentsUsingTool(tool.id);

            return (
              <div
                key={tool.id}
                onClick={() => handleSelectTool(tool)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelectTool(tool);
                  }
                }}
                className={`flex min-w-0 cursor-pointer flex-col justify-between rounded-xl border p-3.5 transition-all ${
                  isSelected
                    ? "border-indigo-500 bg-[var(--bg-surface)] ring-2 ring-indigo-500/20 shadow-sm"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-indigo-500/40"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                        <Wrench className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {tool.name}
                        </h3>
                        <span className="block truncate font-mono text-[10px] text-[var(--text-muted)]">
                          {tool.slug}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={tool.enabled}
                      aria-label={`Toggle ${tool.name}`}
                      disabled={!canBuildTools}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (canBuildTools) toggleToolEnabled(tool.id);
                      }}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        tool.enabled
                          ? "bg-indigo-600"
                          : "bg-slate-300 dark:bg-slate-700"
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          tool.enabled ? "translate-x-4.5" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
                    {tool.description}
                  </p>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-muted)] pt-3">
                  <div className="flex items-center gap-1.5">
                    <Badge variant={tool.enabled ? "success" : "neutral"} dot>
                      {tool.enabled ? "Enabled" : "Disabled"}
                    </Badge>
                    <Badge variant="neutral">{tool.category}</Badge>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    <span>
                      {assignedAgents.length}{" "}
                      {assignedAgents.length === 1 ? "agent" : "agents"}
                    </span>
                    {!tool.isBuiltIn && canBuildTools && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteCustomTool(tool.id);
                        }}
                        className="rounded p-1 text-rose-500 hover:bg-rose-500/10"
                        aria-label={`Delete ${tool.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Viewport-Fit Sticky Inspector & Live Test Runner */}
        <div className="min-w-0 lg:col-span-5">
          {selectedTool && (
            <Card className="sticky top-20 flex max-h-[calc(100vh-6rem)] flex-col overflow-hidden">
              <CardHeader className="shrink-0 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle>{selectedTool.name}</CardTitle>
                    <Badge variant="info">{selectedTool.slug}</Badge>
                  </div>
                  <CardDescription>{selectedTool.description}</CardDescription>
                </div>
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-indigo-500" />
              </CardHeader>

              <CardContent className="min-h-0 flex-1 space-y-3.5 overflow-y-auto">
                {selectedTool.inputSchemaHint && (
                  <div className="rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2 text-xs">
                    <span className="font-medium text-[var(--text-secondary)]">
                      Expected Input:{" "}
                    </span>
                    <code className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                      {selectedTool.inputSchemaHint}
                    </code>
                  </div>
                )}

                {/* Tool Parameters (if any) */}
                {Object.keys(selectedTool.config).length > 0 && (
                  <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Tool Configuration
                    </div>
                    {Object.entries(selectedTool.config).map(([key, val]) => (
                      <div
                        key={key}
                        className="flex items-center justify-between gap-3 text-xs"
                      >
                        <label
                          htmlFor={`cfg-${selectedTool.id}-${key}`}
                          className="font-mono text-[11px] text-[var(--text-secondary)]"
                        >
                          {key}
                        </label>
                        {typeof val === "boolean" ? (
                          <input
                            id={`cfg-${selectedTool.id}-${key}`}
                            type="checkbox"
                            checked={val}
                            disabled={!canBuildTools}
                            onChange={(e) =>
                              updateToolConfigValue(
                                selectedTool.id,
                                key,
                                e.target.checked
                              )
                            }
                            className="accent-indigo-600 disabled:opacity-50"
                          />
                        ) : typeof val === "number" ? (
                          <NumericInput
                            id={`cfg-${selectedTool.id}-${key}`}
                            min={0}
                            max={1000}
                            fallbackValue={val}
                            disabled={!canBuildTools}
                            value={val}
                            onCommit={(nextVal) =>
                              updateToolConfigValue(
                                selectedTool.id,
                                key,
                                nextVal
                              )
                            }
                            className="w-24 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] disabled:opacity-60"
                          />
                        ) : (
                          <input
                            id={`cfg-${selectedTool.id}-${key}`}
                            type="text"
                            disabled={!canBuildTools}
                            value={String(val)}
                            onChange={(e) =>
                              updateToolConfigValue(
                                selectedTool.id,
                                key,
                                e.target.value
                              )
                            }
                            className="w-36 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Test Input (Raw Log Mode or JSON Mode) */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="tool-json-input"
                      className="text-xs font-medium text-[var(--text-secondary)]"
                    >
                      {isRawLogMode ? "Paste Raw Log Text" : "Test Input (JSON)"}
                    </label>
                    <div className="flex items-center gap-2">
                      {selectedTool.slug === "log_extractor" && (
                        <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() => setLogInputMode("raw")}
                            className={`rounded px-2 py-0.5 font-medium ${
                              logInputMode === "raw"
                                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                                : "text-[var(--text-muted)]"
                            }`}
                          >
                            Raw Text
                          </button>
                          <button
                            type="button"
                            onClick={() => setLogInputMode("json")}
                            className={`rounded px-2 py-0.5 font-medium ${
                              logInputMode === "json"
                                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                                : "text-[var(--text-muted)]"
                            }`}
                          >
                            JSON
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (isRawLogMode) {
                            setRawLogMap((prev) => {
                              const next = { ...prev };
                              delete next[selectedTool.id];
                              return next;
                            });
                          } else {
                            setTestInputMap((prev) => ({
                              ...prev,
                              [selectedTool.id]: selectedTool.sampleInput,
                            }));
                          }
                          setRunResult(null);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    </div>
                  </div>

                  {isRawLogMode ? (
                    <textarea
                      id="tool-json-input"
                      rows={5}
                      value={activeRawLogText}
                      onChange={(e) =>
                        setRawLogMap((prev) => ({
                          ...prev,
                          [selectedTool.id]: e.target.value,
                        }))
                      }
                      placeholder="Paste multi-line Nginx, Apache, or application logs directly (no JSON escaping needed)..."
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    />
                  ) : (
                    <textarea
                      id="tool-json-input"
                      rows={4}
                      value={activeInputText}
                      onChange={(e) =>
                        setTestInputMap((prev) => ({
                          ...prev,
                          [selectedTool.id]: e.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    />
                  )}
                  {QUICK_SAMPLE_INPUTS[selectedTool.slug] && !isRawLogMode && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-medium text-[var(--text-muted)]">
                        Presets:
                      </span>
                      {QUICK_SAMPLE_INPUTS[selectedTool.slug].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setTestInputMap((prev) => ({
                              ...prev,
                              [selectedTool.id]: preset.json,
                            }));
                            setRunResult(null);
                          }}
                          className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:border-indigo-500/40 hover:text-indigo-600 dark:hover:text-indigo-300"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <Button
                  variant="primary"
                  className="w-full"
                  loading={running}
                  onClick={() => void handleRunTool()}
                >
                  <Play className="h-3.5 w-3.5" />
                  Run Tool Test
                </Button>

                {/* Output Viewer */}
                {runResult && (
                  <div
                    className={`rounded-xl border p-3.5 text-xs ${
                      runResult.ok
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-rose-500/30 bg-rose-500/10"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          runResult.ok
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {runResult.ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        )}
                        {runResult.ok ? "Execution Succeeded" : "Execution Error"}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        {runResult.latencyMs}ms
                      </span>
                    </div>

                    {runResult.error ? (
                      <p className="mt-2 text-rose-700 dark:text-rose-300">
                        {runResult.error}
                      </p>
                    ) : (
                      <pre className="mt-2.5 max-h-64 overflow-auto rounded-lg border border-[var(--border-muted)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
                        {JSON.stringify(runResult.output, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Add Safe Tool Config Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <Card className="max-h-[90vh] w-full max-w-md overflow-y-auto shadow-2xl">
            <CardHeader>
              <div>
                <CardTitle>Add Tool Configuration</CardTitle>
                <CardDescription>
                  Create a reusable preset backed by a verified platform tool
                  engine (no arbitrary code execution).
                </CardDescription>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                aria-label="Close add tool dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddToolConfig} className="space-y-4">
                <div>
                  <label
                    htmlFor="new-tool-engine"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Predefined Tool Engine
                  </label>
                  <select
                    id="new-tool-engine"
                    value={newToolEngineSlug}
                    onChange={(e) => setNewToolEngineSlug(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  >
                    {PREDEFINED_TOOL_ENGINES.map((eng) => (
                      <option key={eng.slug} value={eng.slug}>
                        {eng.label} ({eng.slug})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="new-tool-name"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Configuration Name
                  </label>
                  <input
                    id="new-tool-name"
                    type="text"
                    required
                    value={newToolName}
                    onChange={(e) => setNewToolName(e.target.value)}
                    placeholder="e.g. Regional Tax & Discount Calculator"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-tool-desc"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Description
                  </label>
                  <input
                    id="new-tool-desc"
                    type="text"
                    value={newToolDesc}
                    onChange={(e) => setNewToolDesc(e.target.value)}
                    placeholder="Describe how agents should use this tool preset"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setAddModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Create Tool Config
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
