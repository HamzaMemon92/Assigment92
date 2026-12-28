"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  KeyRound,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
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
import { PageHeader } from "@/components/ui/page-header";
import { usePlatform } from "@/context/platform-context";
import { getRoleCapabilities } from "@/lib/auth-accounts";
import {
  applyDiscoveredProviderModels,
  syncProviderStatusAndModels,
} from "@/lib/storage";
import type { LLMProvider } from "@/types/platform";

interface TestResult {
  ok: boolean;
  isSimulated: boolean;
  latencyMs: number;
  message: string;
  availableModels?: string[];
}

const KEY_HELP_LINKS: Record<
  string,
  { label: string; url: string; placeholder: string; fieldLabel: string }
> = {
  gemini: {
    label: "Get free key on Google AI Studio",
    url: "https://aistudio.google.com/apikey",
    placeholder: "AIzaSy...",
    fieldLabel: "Google AI Studio API Key",
  },
  cerebras: {
    label: "Get free key (1M tokens/day) on Cerebras Cloud",
    url: "https://cloud.cerebras.ai/",
    placeholder: "csk-...",
    fieldLabel: "Cerebras API Key",
  },
  openrouter: {
    label: "Get free / routed key on OpenRouter",
    url: "https://openrouter.ai/keys",
    placeholder: "sk-or-v1-...",
    fieldLabel: "OpenRouter API Key",
  },
  mistral: {
    label: "Get API key on Mistral Console",
    url: "https://console.mistral.ai/api-keys",
    placeholder: "...",
    fieldLabel: "Mistral AI API Key",
  },
  openai: {
    label: "Manage keys on OpenAI Platform",
    url: "https://platform.openai.com/api-keys",
    placeholder: "sk-proj-...",
    fieldLabel: "OpenAI API Key",
  },
  ollama: {
    label: "Download Ollama for Windows",
    url: "https://ollama.com/download",
    placeholder: "http://localhost:11434 or https://your-tunnel.example",
    fieldLabel: "Ollama Endpoint URL",
  },
};

export default function ProvidersPage() {
  const { state, setState, addActivity } = usePlatform();
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestResult>>(
    {}
  );
  const [sources, setSources] = useState<Record<string, string | null>>({});
  const [configProvider, setConfigProvider] = useState<LLMProvider | null>(
    null
  );
  const [credentialInput, setCredentialInput] = useState("");
  const [savingCredential, setSavingCredential] = useState(false);
  const [credentialFeedback, setCredentialFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [customModelInput, setCustomModelInput] = useState("");
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newModelsText, setNewModelsText] = useState("custom-model-v1");
  const [refreshingEnv, setRefreshingEnv] = useState(false);

  const enabledCount = state.providers.filter((p) => p.enabled).length;
  const liveReadyCount = state.providers.filter(
    (p) => p.kind === "live" && p.status === "ready"
  ).length;
  const canManageProviders = getRoleCapabilities(
    state.security.activeRole
  ).canManageInfrastructure;

  const refreshServerEnvStatus = async () => {
    setRefreshingEnv(true);
    try {
      const res = await fetch("/api/providers");
      if (!res.ok) return;
      const data = (await res.json()) as {
        envConfigured?: Record<string, boolean>;
        sources?: Record<string, string | null>;
        geminiModels?: string[];
        cerebrasModels?: string[];
      };
      if (!data.envConfigured) return;
      const envMap = data.envConfigured;
      if (data.sources) setSources(data.sources);
      setState((prev) =>
        syncProviderStatusAndModels(
          prev,
          envMap,
          data.geminiModels,
          data.cerebrasModels
        )
      );
    } finally {
      setRefreshingEnv(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetch("/api/providers")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            envConfigured?: Record<string, boolean>;
            sources?: Record<string, string | null>;
            geminiModels?: string[];
          } | null
        ) => {
          if (cancelled || !data?.envConfigured) return;
          const envMap = data.envConfigured;
          if (data.sources) setSources(data.sources);
          setState((prev) =>
            syncProviderStatusAndModels(prev, envMap, data.geminiModels)
          );
        }
      )
      .catch(() => {
        // Ignore transient network errors
      });
    return () => {
      cancelled = true;
    };
  }, [setState]);

  const toggleProviderEnabled = (providerId: string) => {
    setState((prev) => ({
      ...prev,
      providers: prev.providers.map((p) =>
        p.id === providerId ? { ...p, enabled: !p.enabled } : p
      ),
    }));
  };

  const updateDefaultModel = (providerId: string, model: string) => {
    setState((prev) => ({
      ...prev,
      providers: prev.providers.map((p) =>
        p.id === providerId ? { ...p, defaultModel: model } : p
      ),
    }));
    if (configProvider?.id === providerId) {
      setConfigProvider((prev) =>
        prev ? { ...prev, defaultModel: model } : null
      );
    }
  };

  const openConfigureModal = (provider: LLMProvider) => {
    setConfigProvider(provider);
    setCredentialInput("");
    setCredentialFeedback(null);
    setCustomModelInput("");
  };

  const handleTestConnection = async (provider: LLMProvider) => {
    setTestingId(provider.id);
    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId: provider.id,
          model: provider.defaultModel,
        }),
      });
      const result = (await res.json()) as TestResult;
      setTestResults((prev) => ({ ...prev, [provider.id]: result }));

      if (provider.kind === "live") {
        setState((prev) => {
          const withStatus = {
            ...prev,
            providers: prev.providers.map((p) =>
              p.id === provider.id
                ? { ...p, status: result.ok ? ("ready" as const) : ("unconfigured" as const) }
                : p
            ),
          };
          return result.availableModels?.length
            ? applyDiscoveredProviderModels(
                withStatus,
                provider.id,
                result.availableModels
              )
            : withStatus;
        });
      }

      addActivity({
        type: "system",
        title: `Provider check: ${provider.name}`,
        detail: result.message,
        provider: provider.name,
        model: provider.defaultModel,
        status: result.isSimulated
          ? "simulated"
          : result.ok
            ? "success"
            : "error",
        latencyMs: result.latencyMs,
        isSimulated: result.isSimulated,
      });
    } catch {
      setTestResults((prev) => ({
        ...prev,
        [provider.id]: {
          ok: false,
          isSimulated: false,
          latencyMs: 0,
          message: "Network error while checking provider endpoint.",
        },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const handleVerifyAndSaveCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configProvider || !credentialInput.trim()) return;

    setSavingCredential(true);
    setCredentialFeedback(null);
    try {
      const res = await fetch("/api/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId: configProvider.id,
          credential: credentialInput.trim(),
          model: configProvider.defaultModel,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        latencyMs?: number;
        availableModels?: string[];
      };

      if (!res.ok || !data.ok) {
        setCredentialFeedback({
          ok: false,
          message: data.message || "Key verification failed.",
        });
        return;
      }

      setCredentialFeedback({
        ok: true,
        message: data.message || "Verified and connected for this session.",
      });
      setCredentialInput("");
      const discovered = data.availableModels;
      setState((prev) => {
        const updated = {
          ...prev,
          providers: prev.providers.map((p) =>
            p.id === configProvider.id
              ? { ...p, enabled: true, status: "ready" as const }
              : p
          ),
        };
        return discovered?.length
          ? applyDiscoveredProviderModels(
              updated,
              configProvider.id,
              discovered
            )
          : updated;
      });
      setSources((prev) => ({ ...prev, [configProvider.id]: "session" }));
      setConfigProvider((prev) => {
        if (!prev) return null;
        if (discovered?.length) {
          const nextDefault = discovered.includes(prev.defaultModel)
            ? prev.defaultModel
            : discovered[0];
          return {
            ...prev,
            enabled: true,
            status: "ready",
            models: discovered,
            defaultModel: nextDefault,
          };
        }
        return { ...prev, enabled: true, status: "ready" };
      });

      addActivity({
        type: "system",
        title: `Connected ${configProvider.name}`,
        detail: `Verified session credential (${configProvider.defaultModel}).`,
        provider: configProvider.name,
        model: configProvider.defaultModel,
        status: "success",
        latencyMs: data.latencyMs,
        isSimulated: false,
      });
    } catch {
      setCredentialFeedback({
        ok: false,
        message: "Network error verifying credential.",
      });
    } finally {
      setSavingCredential(false);
    }
  };

  const handleDisconnectSessionCredential = async () => {
    if (!configProvider) return;
    setSavingCredential(true);
    try {
      await fetch("/api/credentials", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: configProvider.id }),
      });
      await refreshServerEnvStatus();
      setCredentialFeedback({
        ok: true,
        message: "Session credential removed.",
      });
    } finally {
      setSavingCredential(false);
    }
  };

  const handleAddModelToProvider = (e: React.FormEvent) => {
    e.preventDefault();
    if (!configProvider) return;
    const trimmed = customModelInput.trim();
    if (!trimmed) return;
    if (configProvider.models.includes(trimmed)) {
      setCustomModelInput("");
      return;
    }

    setState((prev) => ({
      ...prev,
      providers: prev.providers.map((p) =>
        p.id === configProvider.id
          ? {
              ...p,
              models: [...p.models, trimmed],
              defaultModel: trimmed,
            }
          : p
      ),
    }));
    setConfigProvider((prev) =>
      prev
        ? {
            ...prev,
            models: [...prev.models, trimmed],
            defaultModel: trimmed,
          }
        : null
    );
    setCustomModelInput("");
  };

  const handleCreateProvider = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;

    const models = newModelsText
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean);
    const safeModels = models.length > 0 ? models : ["custom-model-v1"];
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const newProvider: LLMProvider = {
      id: `${slug || "custom"}-${Date.now().toString(36)}`,
      name: cleanName,
      description:
        newDescription.trim() ||
        "Custom simulated provider configuration added from workspace.",
      kind: "simulated",
      enabled: true,
      status: "simulated",
      models: safeModels,
      defaultModel: safeModels[0],
    };

    setState((prev) => ({
      ...prev,
      providers: [...prev.providers, newProvider],
    }));

    setNewName("");
    setNewDescription("");
    setNewModelsText("custom-model-v1");
    setAddModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Models / Providers"
        description="Connect your own API keys (Google AI Studio, Cerebras, OpenRouter, Mistral AI, OpenAI, or Ollama), select lightweight models, and test connections live."
        badge={
          <Badge variant="brand" dot>
            {enabledCount} Enabled · {liveReadyCount} Connected
          </Badge>
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              loading={refreshingEnv}
              onClick={refreshServerEnvStatus}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Status
            </Button>
            {canManageProviders ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setAddModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Provider
              </Button>
            ) : (
              <Badge variant="neutral">
                Read-Only ({state.security.activeRole})
              </Badge>
            )}
          </>
        }
      />

      {/* Security note banner */}
      <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-4 w-4 shrink-0 text-indigo-500" />
          <span>
            {canManageProviders ? (
              <>
                Click <strong>Connect Key</strong> on Google Gemini, Cerebras,
                Mistral AI, OpenRouter, or OpenAI to verify your own API key for this
                session (stored in an{" "}
                <code className="rounded bg-[var(--bg-subtle)] px-1 py-0.5 font-mono text-[11px]">
                  HttpOnly
                </code>{" "}
                server cookie, never in browser storage) or configure server env
                variables.
              </>
            ) : (
              <>
                <strong>{state.security.activeRole} mode:</strong> provider API
                keys and enable/disable toggles are managed by{" "}
                <strong>Platform Admin</strong>. You can run connection tests
                and chat with ready models in Playground.
              </>
            )}
          </span>
        </div>
        <Link
          href="/playground"
          className="shrink-0 font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
        >
          Open Playground →
        </Link>
      </div>

      {/* Providers Grid */}
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        {state.providers.map((provider) => {
          const testResult = testResults[provider.id];
          const sourceLabel = sources[provider.id];
          const supportsByok = Boolean(KEY_HELP_LINKS[provider.id]);

          return (
            <Card
              key={provider.id}
              className="flex min-w-0 flex-col justify-between overflow-hidden"
            >
              <CardHeader className="items-start gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-indigo-600 dark:text-indigo-400">
                    <Cpu className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>{provider.name}</CardTitle>
                      {provider.kind === "simulated" ? (
                        <Badge variant="simulated">Simulated</Badge>
                      ) : (
                        <Badge variant="info">Live API</Badge>
                      )}
                    </div>
                    <CardDescription>{provider.description}</CardDescription>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={provider.enabled}
                  aria-label={`Toggle ${provider.name}`}
                  disabled={!canManageProviders}
                  onClick={() => {
                    if (canManageProviders) toggleProviderEnabled(provider.id);
                  }}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    provider.enabled
                      ? "bg-indigo-600"
                      : "bg-slate-300 dark:bg-slate-700"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      provider.enabled ? "translate-x-4.5" : "translate-x-1"
                    }`}
                  />
                </button>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[var(--text-muted)]">
                      Status:
                    </span>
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
                          ? sourceLabel === "session"
                            ? "Connected (Session)"
                            : "Connected"
                          : provider.kind === "simulated"
                            ? "Simulated Ready"
                            : provider.id === "ollama"
                              ? "Needs Endpoint"
                              : "Needs API Key"}
                    </Badge>
                  </div>
                  {provider.envVarHint && (
                    <span className="rounded border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                      {provider.envVarHint}
                    </span>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`model-${provider.id}`}
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Active Model ({provider.models.length} available)
                  </label>
                  <select
                    id={`model-${provider.id}`}
                    disabled={!canManageProviders}
                    value={provider.defaultModel}
                    onChange={(e) =>
                      updateDefaultModel(provider.id, e.target.value)
                    }
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {provider.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                {testResult && (
                  <div
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                      testResult.ok
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <span>{testResult.message}</span>
                      <span className="ml-1.5 font-mono text-[10px] opacity-80">
                        ({testResult.latencyMs}ms)
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-muted)] pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {canManageProviders && (
                      <Button
                        variant={supportsByok ? "primary" : "secondary"}
                        size="sm"
                        onClick={() => openConfigureModal(provider)}
                      >
                        {supportsByok ? (
                          <>
                            <KeyRound className="h-3.5 w-3.5" />
                            {provider.id === "ollama"
                              ? provider.status === "ready"
                                ? "Manage Endpoint"
                                : "Connect Endpoint"
                              : provider.status === "ready"
                                ? "Manage Key"
                                : "Connect Key"}
                          </>
                        ) : (
                          <>
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            Configure
                          </>
                        )}
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={testingId === provider.id}
                      onClick={() => handleTestConnection(provider)}
                    >
                      Test Connection
                    </Button>
                  </div>

                  {provider.enabled &&
                    (provider.kind === "simulated" ||
                      provider.status === "ready") && (
                      <Link href={`/playground?provider=${provider.id}`}>
                        <Button variant="ghost" size="sm">
                          <MessageSquare className="h-3.5 w-3.5" />
                          Chat
                        </Button>
                      </Link>
                    )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Configure & Connect Key Modal */}
      {configProvider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <Card className="max-h-[90vh] w-full max-w-lg overflow-y-auto shadow-2xl">
            <CardHeader>
              <div>
                <CardTitle>Configure {configProvider.name}</CardTitle>
                <CardDescription>
                  Select an active model and connect your API key or endpoint
                </CardDescription>
              </div>
              <button
                type="button"
                onClick={() => setConfigProvider(null)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                aria-label="Close configuration dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Supported Models */}
              <div>
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Active Model Selection
                </span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {configProvider.models.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updateDefaultModel(configProvider.id, m)}
                      className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                        configProvider.defaultModel === m
                          ? "border-indigo-500 bg-indigo-500/15 font-semibold text-indigo-600 dark:text-indigo-300"
                          : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={handleAddModelToProvider}
                  className="mt-2.5 flex gap-2"
                >
                  <input
                    type="text"
                    value={customModelInput}
                    onChange={(e) => setCustomModelInput(e.target.value)}
                    placeholder="Or add custom model ID (e.g. gemini-3.5-flash-lite)"
                    className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                  <Button type="submit" size="sm" variant="secondary">
                    Add Model
                  </Button>
                </form>
              </div>

              {/* BYOK Session Key Section */}
              {KEY_HELP_LINKS[configProvider.id] ? (
                <form
                  onSubmit={handleVerifyAndSaveCredential}
                  className="space-y-3 border-t border-[var(--border-muted)] pt-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="byok-input"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {KEY_HELP_LINKS[configProvider.id].fieldLabel}
                    </label>
                    <a
                      href={KEY_HELP_LINKS[configProvider.id].url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      {KEY_HELP_LINKS[configProvider.id].label}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <input
                    id="byok-input"
                    type={configProvider.id === "ollama" ? "text" : "password"}
                    value={credentialInput}
                    onChange={(e) => setCredentialInput(e.target.value)}
                    placeholder={KEY_HELP_LINKS[configProvider.id].placeholder}
                    autoComplete="off"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />

                  <p className="text-[11px] text-[var(--text-muted)]">
                    Verified live on the server and saved in a secure{" "}
                    <code className="font-mono">HttpOnly</code> session cookie
                    (never stored in browser localStorage). Alternatively set{" "}
                    <code className="font-mono">
                      {configProvider.envVarHint}
                    </code>{" "}
                    in server env vars.
                  </p>

                  {credentialFeedback && (
                    <div
                      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                        credentialFeedback.ok
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      {credentialFeedback.ok ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{credentialFeedback.message}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {sources[configProvider.id] === "session" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        loading={savingCredential}
                        onClick={handleDisconnectSessionCredential}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        Disconnect Session Key
                      </Button>
                    ) : (
                      <span />
                    )}
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      loading={savingCredential}
                      disabled={!credentialInput.trim()}
                    >
                      Verify & Connect
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-3 text-xs text-violet-700 dark:text-violet-300">
                  This provider runs in simulated mode and requires no API key.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Add Provider Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <Card className="max-h-[90vh] w-full max-w-md overflow-y-auto shadow-2xl">
            <CardHeader>
              <div>
                <CardTitle>Add Custom Provider</CardTitle>
                <CardDescription>
                  Register an additional simulated model gateway card
                </CardDescription>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                aria-label="Close add provider dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateProvider} className="space-y-4">
                <div>
                  <label
                    htmlFor="new-provider-name"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Provider Name
                  </label>
                  <input
                    id="new-provider-name"
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Groq / Together AI"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-provider-desc"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Description
                  </label>
                  <input
                    id="new-provider-desc"
                    type="text"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Simulated high-speed inference gateway"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-provider-models"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Supported Models (comma-separated)
                  </label>
                  <input
                    id="new-provider-models"
                    type="text"
                    value={newModelsText}
                    onChange={(e) => setNewModelsText(e.target.value)}
                    placeholder="llama-3.3-70b-versatile, mixtral-8x7b"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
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
                    Create Provider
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
