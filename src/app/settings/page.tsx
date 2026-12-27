"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  LogOut,
  Moon,
  RotateCcw,
  Save,
  Sliders,
  Sun,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/numeric-input";
import { PageHeader } from "@/components/ui/page-header";
import { usePlatform } from "@/context/platform-context";
import { useTheme } from "@/context/theme-context";
import {
  getRoleCapabilities,
  isAdminAccountEmail,
} from "@/lib/auth-accounts";
import type { SecuritySettings } from "@/types/platform";

const OUTPUT_TOKEN_PRESETS = [256, 512, 1024, 2048, 4096];

export default function SettingsPage() {
  const { state, setState, addActivity, resetDemoState } = usePlatform();
  const { theme, setTheme } = useTheme();

  // Buffered edits (null = in sync with saved workspace state)
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftOutputTokens, setDraftOutputTokens] = useState<number | null>(
    null
  );
  const [draftInputTokens, setDraftInputTokens] = useState<number | null>(null);
  const [draftRpm, setDraftRpm] = useState<number | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const effectiveName = draftName ?? state.session.name;
  const effectiveOutputTokens =
    draftOutputTokens ?? state.security.defaultMaxOutputTokens;
  const effectiveInputTokens =
    draftInputTokens ?? state.security.defaultMaxInputTokens;
  const effectiveRpm = draftRpm ?? state.security.maxRequestsPerMinute;

  const isDirty =
    (draftName !== null && draftName.trim() !== state.session.name) ||
    (draftOutputTokens !== null &&
      draftOutputTokens !== state.security.defaultMaxOutputTokens) ||
    (draftInputTokens !== null &&
      draftInputTokens !== state.security.defaultMaxInputTokens) ||
    (draftRpm !== null && draftRpm !== state.security.maxRequestsPerMinute);

  const updateSession = (patch: Partial<typeof state.session>) => {
    setState((prev) => ({
      ...prev,
      session: { ...prev.session, ...patch },
    }));
  };

  const updateSecurity = (patch: Partial<SecuritySettings>) => {
    setState((prev) => ({
      ...prev,
      security: { ...prev.security, ...patch },
    }));
  };

  const clearDrafts = () => {
    setDraftName(null);
    setDraftOutputTokens(null);
    setDraftInputTokens(null);
    setDraftRpm(null);
  };

  const handleSaveSettings = () => {
    const cleanName = effectiveName.trim() || state.session.name;
    setState((prev) => ({
      ...prev,
      session: {
        ...prev.session,
        name: cleanName,
      },
      security: {
        ...prev.security,
        defaultMaxOutputTokens: effectiveOutputTokens,
        defaultMaxInputTokens: effectiveInputTokens,
        maxRequestsPerMinute: effectiveRpm,
      },
    }));
    clearDrafts();
    setJustSaved(true);
    addActivity({
      type: "system",
      title: "Updated workspace settings",
      detail: `Output ${effectiveOutputTokens} tok · Input ${effectiveInputTokens} tok · ${effectiveRpm} req/min`,
      status: "success",
      isSimulated: false,
    });
  };

  const handleResetAll = () => {
    clearDrafts();
    setJustSaved(false);
    resetDemoState();
  };

  const isAdminAccount = isAdminAccountEmail(state.session.email);
  const roleCaps = getRoleCapabilities(state.security.activeRole);
  const canEditAdminPolicies = roleCaps.canManageInfrastructure;
  const isViewerRole = state.security.activeRole === "Viewer";

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Workspace Settings"
        description="Manage your account identity, appearance, and request budget preferences."
        badge={
          <Badge variant="brand" dot>
            {state.security.activeRole}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isDirty ? (
              <>
                <Badge variant="warning">Unsaved changes</Badge>
                <Button variant="ghost" size="sm" onClick={clearDrafts}>
                  Discard
                </Button>
              </>
            ) : justSaved ? (
              <Badge variant="success" dot>
                Saved to workspace
              </Badge>
            ) : null}
            {!isViewerRole && (
              <Button
                variant="primary"
                size="sm"
                disabled={!isDirty}
                onClick={handleSaveSettings}
              >
                <Save className="h-3.5 w-3.5" />
                Save Settings
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void fetch("/api/auth/login", { method: "DELETE" }).catch(() => {});
                updateSession({ signedIn: false });
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </Button>
          </div>
        }
      />

      <div className="grid min-w-0 gap-6 lg:grid-cols-12">
        {/* Left column */}
        <div className="min-w-0 space-y-6 lg:col-span-7">
          {/* Account & Identity */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Account & Workspace Identity</CardTitle>
                <CardDescription>
                  User profile, workspace identifier, and active access role
                </CardDescription>
              </div>
              <UserCheck className="h-4 w-4 text-indigo-500" />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="settings-name"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Display Name
                  </label>
                  <input
                    id="settings-name"
                    type="text"
                    disabled={isViewerRole}
                    value={effectiveName}
                    onChange={(e) => {
                      setDraftName(e.target.value);
                      setJustSaved(false);
                    }}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </div>
                <div>
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">
                    Account Email
                  </span>
                  <div className="mt-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-muted)]">
                    {state.session.email}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">
                    User ID
                  </span>
                  <div className="mt-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-muted)]">
                    {state.session.userId}
                  </div>
                </div>
                <div>
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">
                    Workspace ID
                  </span>
                  <div className="mt-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-muted)]">
                    {state.session.workspaceId}
                  </div>
                </div>
                <div>
                  {isAdminAccount ? (
                    <>
                      <label
                        htmlFor="settings-role"
                        className="block text-xs font-medium text-[var(--text-secondary)]"
                      >
                        Active Role (Admin Preview)
                      </label>
                      <select
                        id="settings-role"
                        value={state.security.activeRole}
                        onChange={(e) =>
                          updateSecurity({
                            activeRole: e.target
                              .value as SecuritySettings["activeRole"],
                          })
                        }
                        className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="Platform Admin">Platform Admin</option>
                        <option value="AI Developer">AI Developer</option>
                        <option value="Viewer">Viewer</option>
                      </select>
                    </>
                  ) : (
                    <>
                      <span className="block text-xs font-medium text-[var(--text-secondary)]">
                        Assigned Role
                      </span>
                      <div className="mt-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]">
                        {state.security.activeRole}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Dynamic Token & Quota Controls */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Model Token & Rate Controls</CardTitle>
                <CardDescription>
                  Configure response length limits and per-minute request quotas
                  for your active session.
                </CardDescription>
              </div>
              <Sliders className="h-4 w-4 text-indigo-500" />
            </CardHeader>
            <CardContent className="space-y-5">
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="max-output-tokens"
                    className="text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Default Max Output Tokens
                  </label>
                  <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    {effectiveOutputTokens} tokens
                  </span>
                </div>
                <input
                  id="max-output-tokens"
                  type="range"
                  min={128}
                  max={4096}
                  step={128}
                  disabled={!canEditAdminPolicies}
                  value={effectiveOutputTokens}
                  onChange={(e) => {
                    setDraftOutputTokens(Number(e.target.value));
                    setJustSaved(false);
                  }}
                  className="mt-2 w-full accent-indigo-600 disabled:opacity-50"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {OUTPUT_TOKEN_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={!canEditAdminPolicies}
                      onClick={() => {
                        setDraftOutputTokens(preset);
                        setJustSaved(false);
                      }}
                      className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors disabled:opacity-50 ${
                        effectiveOutputTokens === preset
                          ? "border-indigo-500 bg-indigo-500/15 font-semibold text-indigo-600 dark:text-indigo-300"
                          : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="max-input-tokens"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Max Input Token Budget
                  </label>
                  {canEditAdminPolicies ? (
                    <NumericInput
                      id="max-input-tokens"
                      min={256}
                      max={16384}
                      step={256}
                      fallbackValue={2048}
                      value={effectiveInputTokens}
                      onCommit={(val) => {
                        setDraftInputTokens(val);
                        setJustSaved(false);
                      }}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    />
                  ) : (
                    <div className="mt-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-sm text-[var(--text-muted)]">
                      {state.security.defaultMaxInputTokens} tokens (Admin managed)
                    </div>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="rpm-limit"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Requests Per Minute Limit
                  </label>
                  {canEditAdminPolicies ? (
                    <NumericInput
                      id="rpm-limit"
                      min={1}
                      max={120}
                      fallbackValue={60}
                      value={effectiveRpm}
                      onCommit={(val) => {
                        setDraftRpm(val);
                        setJustSaved(false);
                      }}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    />
                  ) : (
                    <div className="mt-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-sm text-[var(--text-muted)]">
                      {state.security.maxRequestsPerMinute} req/min (Admin
                      managed)
                    </div>
                  )}
                </div>
              </div>

              {canEditAdminPolicies && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-muted)] pt-4">
                  <div className="flex items-center gap-2 text-xs">
                    {isDirty ? (
                      <span className="font-medium text-amber-600 dark:text-amber-400">
                        You have unsaved token or rate quota changes.
                      </span>
                    ) : justSaved ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Settings saved and applied to Playground &amp; Agents.
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">
                        Click Save Settings after changing quotas.
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {isDirty && (
                      <Button variant="ghost" size="sm" onClick={clearDrafts}>
                        Discard
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!isDirty}
                      onClick={handleSaveSettings}
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save Settings
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right column */}
        <div className="min-w-0 space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>
                  Choose your default workspace interface theme
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTheme("light")}
                className={`flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all ${
                  theme === "light"
                    ? "border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30"
                    : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                <Sun className="h-4 w-4 text-amber-500" />
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Light Mode
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Clean bright workspace
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={`flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all ${
                  theme === "dark"
                    ? "border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30"
                    : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                <Moon className="h-4 w-4 text-indigo-400" />
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Dark Mode
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Low-glare dark workspace
                  </div>
                </div>
              </button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Workspace Storage</CardTitle>
                <CardDescription>
                  Manage saved workspace configuration and session preferences
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                variant="secondary"
                className="w-full justify-start"
                disabled={!canEditAdminPolicies}
                onClick={handleResetAll}
              >
                <RotateCcw className="h-4 w-4" />
                Reset Workspace to Defaults
              </Button>
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                Same action as <strong>Reset Workspace</strong> in the top bar:
                restores default quotas (<code className="font-mono">60 req/min</code>,{" "}
                <code className="font-mono">2048/1024 tok</code>), 3 starter
                agents, 8 built-in tools, and seed logs. Server session API keys
                stay until cleared in Access &amp; Security.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
