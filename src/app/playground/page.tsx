import React, { Suspense } from "react";
import { PlaygroundClient } from "@/components/playground/playground-client";

export default function PlaygroundPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-muted)]">
          Loading AI Playground...
        </div>
      }
    >
      <PlaygroundClient />
    </Suspense>
  );
}
