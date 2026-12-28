"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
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
import {
  getRoleCapabilities,
  isAdminAccountEmail,
} from "@/lib/auth-accounts";
import type { SecuritySettings } from "@/types/platform";

const ROLE_MATRIX: Array<{
  role: SecuritySettings["activeRole"];
  summary: string;
  permissions: string[];
}> = [
  {
    role: "Platform Admin",
    summary:
      "Full workspace governance, credentials, MCP, integrations, and RBAC control.",
    permissions: [
      "Manage API keys, providers, integrations & server connections",
      "Add/disconnect MCP servers & modify rate/token/SSRF policies",
      "Create, edit, delete Agents & Tool configs + reset workspace",
    ],
  },
  {
    role: "AI Developer",
    summary: "Build & test Agents, Tools, and Playground within admin policies.",
    permissions: [
      "Create, edit, toggle & delete Agents and Tool presets",
      "Refresh & invoke MCP tools + run Playground / Fallback tests",
      "Providers, Integrations, Rate Limits & Reset Workspace locked",
    ],
  },
  {
    role: "Viewer",
    summary: "Read-only workspace inspection and safe Playground / Agent testing.",
    permissions: [
      "View Overview, Monitoring logs, Agents & Security status",
      "Run Playground chats, Agent test chats & Tools in read-only mode",
      "All create/edit/delete & credential/policy changes locked",
    ],
  },
];

export default function SecurityPage() {
  const { state, setState, addActivity } = usePlatform();
  const [providerCreds, setProviderCreds] = useState<
    Record<string, { configured: boolean; source: string | null }>
  >({});
  const [githubMcpStatus, setGithubMcpStatus] = useState<{
    configured: boolean;
    source: string | null;
  }>({ configured: false, source: null });
  const [clearingCreds, setClearingCreds] = useState(false);

  const isAdminAccount = isAdminAccountEmail(state.session.email);
  const isAdmin = getRoleCapabilities(
    state.security.activeRole
  ).canManageInfrastructure;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/providers").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/mcp/status").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([provData, mcpData]) => {
        if (cancelled) return;
        if (provData?.envConfigured) {
          const map: Record<
            string,
            { configured: boolean; source: string | null }
          > = {};
          for (const key of [
            "gemini",
            "cerebras",
            "openrouter",
            "mistral",
            "openai",
            "ollama",
          ]) {
            map[key] = {
              configured: Boolean(provData.envConfigured[key]),
              source: provData.sources?.[key] ?? null,
            };
          }
          setProviderCreds(map);
        }
        if (mcpData) {
          setGithubMcpStatus({
            configured: Boolean(mcpData.githubTokenConfigured),
            source: mcpData.source ?? null,
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const updateSecurity = (patch: Partial<SecuritySettings>) => {
    setState((prev) => ({
      ...prev,
      security: { ...prev.security, ...patch },
    }));
  };

  const clearSessionCookies = async () => {
    setClearingCreds(true);
    try {
      await fetch("/api/credentials", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      setProviderCreds((prev) => {
        const next: typeof prev = {};
        for (const [k, v] of Object.entries(prev)) {
          next[k] =
            v.source === "session"
              ? { configured: false, source: null }
              : v;
        }
        return next;
      });
      setGithubMcpStatus((prev) =>
        prev.source === "session"
          ? { configured: false, source: null }
          : prev
      );
      addActivity({
        type: "system",
        title: "Cleared session API credentials",
        detail: "Removed all temporary HttpOnly session keys from server cookie.",
        status: "success",
        isSimulated: false,
      });
    } finally {
      setClearingCreds(false);
    }
  };

  const credentialRows = [
    {
      label: "Google Gemini",
      envVar: "GEMINI_API_KEY",
      status: providerCreds.gemini,
      href: "/providers",
    },
    {
      label: "Cerebras Inference",
      envVar: "CEREBRAS_API_KEY",
      status: providerCreds.cerebras,
      href: "/providers",
    },
    {
      label: "OpenRouter",
      envVar: "OPENROUTER_API_KEY",
      status: providerCreds.openrouter,
      href: "/providers",
    },
    {
      label: "Mistral AI",
      envVar: "MISTRAL_API_KEY",
      status: providerCreds.mistral,
      href: "/providers",
    },
    {
      label: "OpenAI",
      envVar: "OPENAI_API_KEY",
      status: providerCreds.openai,
      href: "/providers",
    },
    {
      label: "Ollama Endpoint",
      envVar: "OLLAMA_BASE_URL",
      status: providerCreds.ollama,
      href: "/providers",
    },
    {
      label: "GitHub MCP Token",
      envVar: "GITHUB_MCP_TOKEN",
      status: githubMcpStatus,
      href: "/mcp-servers",
    },
  ];

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Access & Security"
        description="Inspect server-side credential posture, role permissions, rate limits, and endpoint guardrails."
        badge={
          <Badge variant="brand" dot>
            {state.security.activeRole}
          </Badge>
        }
        actions={
          isAdmin ? (
            <Button
              variant="secondary"
              size="sm"
              loading={clearingCreds}
              onClick={() => void clearSessionCookies()}
            >
              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
              Clear Session Keys
            </Button>
          ) : (
            <Badge variant="neutral">Read-Only ({state.security.activeRole})</Badge>
          )
        }
      />

      <div className="grid min-w-0 gap-6 lg:grid-cols-12">
        {/* Left: Credentials & Security Controls (7 cols) */}
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Server-Side Credential Posture</CardTitle>
                <CardDescription>
                  Secrets stay in server env variables or HttpOnly session
                  cookies and are never rendered in browser code
                </CardDescription>
              </div>
              <KeyRound className="h-4 w-4 text-indigo-500" />
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-muted)] p-0">
              {credentialRows.map((row) => (
                <div
                  key={row.envVar}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--text-primary)]">
                      {row.label}
                    </div>
                    <code className="block truncate font-mono text-[11px] text-[var(--text-muted)]">
                      {row.envVar} • Masked (••••••••)
                    </code>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <Badge
                      dot
                      variant={row.status?.configured ? "success" : "neutral"}
                    >
                      {row.status?.configured
                        ? row.status.source === "session"
                          ? "Session Active"
                          : "Env Configured"
                        : "Not Configured"}
                    </Badge>
                    <Link
                      href={row.href}
                      className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Manage
                    </Link>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Rate Limits & Guardrail Policies</CardTitle>
                <CardDescription>
                  Enforced by /api/chat, /api/agents/run, and MCP client
                  validation
                </CardDescription>
              </div>
              <Sliders className="h-4 w-4 text-indigo-500" />
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="sec-rpm"
                    className="block font-medium text-[var(--text-secondary)]"
                  >
                    Rate Limit (req/min)
                  </label>
                  {isAdmin ? (
                    <NumericInput
                      id="sec-rpm"
                      min={1}
                      max={120}
                      fallbackValue={60}
                      value={state.security.maxRequestsPerMinute}
                      onCommit={(val) =>
                        updateSecurity({ maxRequestsPerMinute: val })
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    />
                  ) : (
                    <div className="mt-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-sm text-[var(--text-muted)]">
                      {state.security.maxRequestsPerMinute}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="sec-in-tok"
                    className="block font-medium text-[var(--text-secondary)]"
                  >
                    Max Input Tokens
                  </label>
                  <NumericInput
                    id="sec-in-tok"
                    min={256}
                    max={16384}
                    step={256}
                    fallbackValue={2048}
                    disabled={!isAdmin}
                    value={state.security.defaultMaxInputTokens}
                    onCommit={(val) =>
                      updateSecurity({ defaultMaxInputTokens: val })
                    }
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] disabled:opacity-60"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sec-out-tok"
                    className="block font-medium text-[var(--text-secondary)]"
                  >
                    Max Output Tokens
                  </label>
                  <NumericInput
                    id="sec-out-tok"
                    min={64}
                    max={4096}
                    step={64}
                    fallbackValue={1024}
                    disabled={!isAdmin}
                    value={state.security.defaultMaxOutputTokens}
                    onCommit={(val) =>
                      updateSecurity({ defaultMaxOutputTokens: val })
                    }
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-2">
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--text-primary)]">
                        Strict MCP Endpoint Validation (SSRF Guard)
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Enforces HTTPS and blocks loopback/private network IP
                        targets.
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.security.strictEndpointValidation}
                    disabled={!isAdmin}
                    onChange={(e) =>
                      updateSecurity({
                        strictEndpointValidation: e.target.checked,
                      })
                    }
                    className="shrink-0 accent-indigo-600"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Lock className="h-4 w-4 shrink-0 text-indigo-500" />
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--text-primary)]">
                        Redact Sensitive Headers & Tokens in Logs
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Prevents Bearer tokens and API keys from entering
                        activity logs.
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.security.redactSensitiveLogs}
                    disabled={!isAdmin}
                    onChange={(e) =>
                      updateSecurity({ redactSensitiveLogs: e.target.checked })
                    }
                    className="shrink-0 accent-indigo-600"
                  />
                </label>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Role & Access Matrix (5 cols) */}
        <Card className="h-fit min-w-0 lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Role & Access Matrix</CardTitle>
              <CardDescription>
                {isAdminAccount
                  ? "Workspace RBAC policy tiers (Admin can preview roles)"
                  : "Assigned permissions locked to your workspace account"}
              </CardDescription>
            </div>
            <Badge variant="brand" className="shrink-0 whitespace-nowrap">
              RBAC Enforced
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {ROLE_MATRIX.map((entry) => {
              const isCurrent = state.security.activeRole === entry.role;
              return (
                <div
                  key={entry.role}
                  className={`rounded-xl border p-3.5 transition-colors ${
                    isCurrent
                      ? "border-indigo-500 bg-indigo-500/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {entry.role}
                    </span>
                    {isCurrent ? (
                      <Badge variant="brand" dot>
                        Active
                      </Badge>
                    ) : (
                      isAdminAccount && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            updateSecurity({ activeRole: entry.role })
                          }
                        >
                          Switch
                        </Button>
                      )
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    {entry.summary}
                  </p>
                  <ul className="mt-2.5 space-y-1 text-[11px] text-[var(--text-secondary)]">
                    {entry.permissions.map((perm) => (
                      <li key={perm} className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" />
                        <span>{perm}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}

            {!isAdmin && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-700 dark:text-amber-300">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {isAdminAccount ? (
                    <>
                      Previewing as <strong>{state.security.activeRole}</strong>.
                      Use <strong>Switch</strong> above or the top-right account
                      menu to return to <strong>Platform Admin</strong>.
                    </>
                  ) : (
                    <>
                      Signed in as <strong>{state.security.activeRole}</strong>.
                      Sign in with the Platform Admin account to edit security
                      controls and API credentials.
                    </>
                  )}
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
