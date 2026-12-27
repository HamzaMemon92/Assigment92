"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, Clock, Cpu, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ActivityEvent } from "@/types/platform";

interface ActivityDetailModalProps {
  event: ActivityEvent | null;
  onClose: () => void;
}

export function ActivityDetailModal({
  event,
  onClose,
}: ActivityDetailModalProps) {
  if (!event) return null;

  const formattedTime = (() => {
    try {
      return new Date(event.timestamp).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "medium",
      });
    } catch {
      return event.timestamp;
    }
  })();

  const defaultHref =
    event.href ??
    (event.type === "agent"
      ? "/agents"
      : event.type === "playground"
        ? "/playground"
        : event.type === "tool"
          ? "/tools"
          : event.type === "mcp"
            ? "/mcp-servers"
            : undefined);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <Card className="flex max-h-[85vh] flex-col overflow-hidden shadow-2xl">
        <CardHeader className="border-b border-[var(--border-muted)]">
          <div className="min-w-0 flex-1 pr-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                dot
                variant={
                  event.isSimulated
                    ? "simulated"
                    : event.status === "success"
                      ? "success"
                      : "error"
                }
              >
                {event.isSimulated
                  ? "Simulated"
                  : event.status === "success"
                    ? "Live Success"
                    : "Error"}
              </Badge>
              <Badge variant="neutral">{event.type.toUpperCase()}</Badge>
            </div>
            <CardTitle className="mt-2 truncate">{event.title}</CardTitle>
            <CardDescription className="mt-1 flex flex-wrap items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formattedTime}
              </span>
              {(event.provider || event.model) && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <Cpu className="h-3 w-3" />
                  {event.provider ?? "Platform"}
                  {event.model ? ` / ${event.model}` : ""}
                </span>
              )}
              {event.tokensUsed !== undefined && (
                <span className="font-mono">{event.tokensUsed} tok</span>
              )}
              {event.latencyMs !== undefined && (
                <span className="font-mono">{event.latencyMs}ms</span>
              )}
            </CardDescription>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close activity details"
            className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </CardHeader>

        <CardContent className="space-y-4 overflow-y-auto p-5 text-xs">
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Task / Input / Summary
            </div>
            <pre className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
              {event.inputPreview || event.detail}
            </pre>
          </div>

          {event.inputPreview &&
            event.detail &&
            event.detail !== event.inputPreview && (
              <div>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Execution Summary
                </div>
                <div className="rounded-xl border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                  {event.detail}
                </div>
              </div>
            )}

          {event.outputPreview && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Output / Response
              </div>
              <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
                {event.outputPreview}
              </pre>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[var(--border-muted)] pt-3">
            {defaultHref ? (
              <Link href={defaultHref} onClick={onClose}>
                <Button variant="secondary" size="sm">
                  Open in Workspace
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <span />
            )}
            <Button variant="primary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
