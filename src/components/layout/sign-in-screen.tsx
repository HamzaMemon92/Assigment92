"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Layers,
  LogIn,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { usePlatform } from "@/context/platform-context";
import type { WorkspaceRole } from "@/lib/auth-accounts";

export function SignInScreen() {
  const { state, setState } = usePlatform();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        user?: {
          userId: string;
          name: string;
          email: string;
          role: WorkspaceRole;
        };
      };

      if (!res.ok || !data.ok || !data.user) {
        setError(data.error || "Invalid work email or password.");
        return;
      }

      const signedUser = data.user;
      setState((prev) => ({
        ...prev,
        session: {
          ...prev.session,
          signedIn: true,
          userId: signedUser.userId,
          name: signedUser.name,
          email: signedUser.email,
        },
        security: {
          ...prev.security,
          activeRole: signedUser.role,
        },
      }));
    } catch {
      setError("Network error verifying workspace credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-4 py-12 text-[var(--text-primary)]">
      <Card className="w-full max-w-md border-[var(--border-subtle)] shadow-lg">
        <CardContent className="p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                Sign in to Aether AI
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Centralized AI Control Plane · Workspace{" "}
                {state.session.workspaceId}
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSignIn(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="signin-email"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Work Email
              </label>
              <input
                id="signin-email"
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                placeholder="name@aether.ai"
                autoComplete="email"
                className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="signin-password"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="signin-password"
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] py-2 pr-10 pl-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                Access permissions are assigned automatically based on your
                account.
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              className="w-full"
            >
              <LogIn className="h-4 w-4" />
              Sign In to Workspace
            </Button>
          </form>

          <div className="mt-5 flex items-start gap-2 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-3 text-[11px] text-[var(--text-muted)]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
            <span>
              Contact your Workspace Admin or refer to the platform SOP for
              assigned credentials. Server API keys and GitHub tokens stay
              isolated on the server.
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
