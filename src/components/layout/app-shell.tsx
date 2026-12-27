"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  ChevronDown,
  Layers,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  RotateCcw,
  Settings,
  Sun,
  User,
  X,
} from "lucide-react";
import { NAV_GROUPS, NAV_ITEMS } from "@/components/layout/nav-items";
import { SignInScreen } from "@/components/layout/sign-in-screen";
import { Button } from "@/components/ui/button";
import { usePlatform } from "@/context/platform-context";
import { useTheme } from "@/context/theme-context";
import {
  getRoleCapabilities,
  isAdminAccountEmail,
} from "@/lib/auth-accounts";
import type { SecuritySettings } from "@/types/platform";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { state, setState, resetDemoState } = usePlatform();
  const { theme, setTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  if (!state.session.signedIn) {
    return <SignInScreen />;
  }

  const connectedMcpCount = state.mcpServers.filter(
    (s) => s.status === "connected"
  ).length;
  const isAdminAccount = isAdminAccountEmail(state.session.email);
  const roleCaps = getRoleCapabilities(state.security.activeRole);
  const activeItem =
    NAV_ITEMS.find((item) => item.href === pathname) ??
    (pathname === "/settings"
      ? { label: "Settings", href: "/settings" }
      : NAV_ITEMS[0]);

  const handleRoleSwitch = (role: SecuritySettings["activeRole"]) => {
    setState((prev) => ({
      ...prev,
      security: {
        ...prev.security,
        activeRole: role,
      },
    }));
    setAccountMenuOpen(false);
  };

  const handleSignOut = () => {
    setAccountMenuOpen(false);
    void fetch("/api/auth/login", { method: "DELETE" }).catch(() => {});
    setState((prev) => ({
      ...prev,
      session: {
        ...prev.session,
        signedIn: false,
      },
    }));
  };

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav aria-label="Primary navigation" className="flex-1 space-y-5 px-3 py-4">
      {NAV_GROUPS.map((group) => (
        <div key={group}>
          <div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
            {group}
          </div>
          <ul className="space-y-0.5">
            {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-150 ${
                      isActive
                        ? "bg-white/10 text-white shadow-xs ring-1 ring-white/10"
                        : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          isActive
                            ? "text-indigo-400"
                            : "text-slate-500 group-hover:text-slate-300"
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {item.highlightMcp && (
                      <span
                        title={
                          connectedMcpCount > 0
                            ? `${connectedMcpCount} MCP connected`
                            : "No MCP connected"
                        }
                        className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                          connectedMcpCount > 0
                            ? "bg-emerald-500/15 text-emerald-400"
                            : "bg-white/5 text-slate-400"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            connectedMcpCount > 0
                              ? "bg-emerald-400"
                              : "bg-slate-500"
                          }`}
                        />
                        {connectedMcpCount > 0 ? "Live" : "Idle"}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const renderSidebarFooter = (onNavigate?: () => void) => (
    <div className="space-y-2 border-t border-white/10 p-3">
      <Link
        href="/mcp-servers"
        onClick={onNavigate}
        className="block rounded-xl border border-white/10 bg-white/[0.04] p-2.5 transition-colors hover:bg-white/[0.07]"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-200">
            GitHub MCP
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium ${
              connectedMcpCount > 0
                ? "bg-emerald-500/15 text-emerald-400"
                : "bg-slate-800 text-slate-400"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connectedMcpCount > 0 ? "bg-emerald-400" : "bg-slate-500"
              }`}
            />
            {connectedMcpCount > 0 ? "Connected" : "Offline"}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
          <span>
            {connectedMcpCount > 0
              ? "Live MCP tools synced"
              : "Connect server & tools"}
          </span>
          <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" />
        </div>
      </Link>

      <Link
        href="/settings"
        onClick={onNavigate}
        className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
          pathname === "/settings"
            ? "bg-white/10 text-white ring-1 ring-white/10"
            : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100"
        }`}
      >
        <span className="flex items-center gap-2.5">
          <Settings
            className={`h-4 w-4 ${
              pathname === "/settings" ? "text-indigo-400" : "text-slate-500"
            }`}
          />
          <span>Settings</span>
        </span>
        <span className="truncate font-mono text-[10px] text-slate-500">
          {state.session.email}
        </span>
      </Link>
    </div>
  );

  return (
    <div className="flex min-h-screen overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sticky Dark Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-white/10 bg-[#0B0D13] lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-white/10 px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm ring-1 ring-indigo-400/30">
            <Layers className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 text-sm font-semibold tracking-tight text-white">
              Aether AI
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                v1.0
              </span>
            </div>
            <div className="text-[11px] text-slate-400">Control Plane</div>
          </div>
        </div>

        <div className="flex flex-1 flex-col overflow-y-auto">
          {renderNavLinks()}
        </div>

        {renderSidebarFooter()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 flex-col bg-[#0B0D13] shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <Layers className="h-4 w-4" />
                </div>
                <span className="text-sm font-semibold text-white">
                  Aether AI
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderNavLinks(() => setMobileOpen(false))}
            </div>
            {renderSidebarFooter(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="shrink-0 rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-[var(--text-muted)] sm:inline">
                Workspace
              </span>
              <span className="hidden text-[var(--border-subtle)] sm:inline">
                /
              </span>
              <span className="truncate font-semibold text-[var(--text-primary)]">
                {activeItem.label}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Light / Dark Theme Switcher */}
            <div
              role="group"
              aria-label="Theme mode"
              className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
            >
              <button
                type="button"
                onClick={() => setTheme("light")}
                aria-pressed={theme === "light"}
                title="Switch to Light Mode"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  theme === "light"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Light</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme("dark")}
                aria-pressed={theme === "dark"}
                title="Switch to Dark Mode"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  theme === "dark"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dark</span>
              </button>
            </div>

            <Link
              href="/playground"
              className="hidden items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-500/15 dark:text-indigo-300 sm:inline-flex"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Quick Chat
            </Link>

            {roleCaps.canManageInfrastructure && (
              <div className="hidden xl:block">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={resetDemoState}
                  title="Reset local workspace configurations back to defaults"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Workspace</span>
                </Button>
              </div>
            )}

            {/* User Account Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-semibold text-white">
                  {state.session.name.charAt(0).toUpperCase()}
                </span>
                <span className="hidden max-w-[140px] truncate md:inline">
                  {state.session.email}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </button>

              {accountMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setAccountMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="menu"
                    className="absolute right-0 z-50 mt-2 w-64 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-xl"
                  >
                    <div className="border-b border-[var(--border-muted)] px-2.5 py-2">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {state.session.name}
                      </div>
                      <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                        {state.session.email}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                        <span>ID: {state.session.userId}</span>
                        <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-medium text-indigo-600 dark:text-indigo-300">
                          {state.security.activeRole}
                        </span>
                      </div>
                    </div>

                    {isAdminAccount ? (
                      <div className="py-1.5">
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Preview Role (Admin Only)
                        </div>
                        {(
                          ["Platform Admin", "AI Developer", "Viewer"] as const
                        ).map((r) => (
                          <button
                            key={r}
                            type="button"
                            role="menuitem"
                            onClick={() => handleRoleSwitch(r)}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                              state.security.activeRole === r
                                ? "bg-indigo-500/10 font-medium text-indigo-600 dark:text-indigo-300"
                                : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <User className="h-3.5 w-3.5" />
                              {r}
                            </span>
                            {state.security.activeRole === r && (
                              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="px-2.5 py-2 text-[11px] text-[var(--text-muted)]">
                        Assigned role:{" "}
                        <span className="font-medium text-[var(--text-primary)]">
                          {state.security.activeRole}
                        </span>
                        . Role switching is restricted to Admin.
                      </div>
                    )}

                    <div className="border-t border-[var(--border-muted)] pt-1.5">
                      <Link
                        href="/settings"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        Account & Token Settings
                      </Link>
                      {roleCaps.canManageInfrastructure && (
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            resetDemoState();
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reset Workspace
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1400px] flex-1 px-3 py-4 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
