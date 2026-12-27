"use client";

import React, { useState } from "react";

interface NumericInputProps {
  id?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  fallbackValue?: number;
  disabled?: boolean;
  onCommit: (nextValue: number) => void;
  className?: string;
}

/**
 * Controlled integer input that allows full clearing (e.g. "60" -> "" -> "30"),
 * supports keyboard Up/Down stepping, and avoids browser dark-mode white spinners.
 */
export function NumericInput({
  id,
  value,
  min,
  max,
  step = 1,
  fallbackValue,
  disabled = false,
  onCommit,
  className = "",
}: NumericInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const displayValue = draft !== null ? draft : String(value);

  const clampValue = (raw: number): number => {
    const rounded = Math.round(raw);
    return Math.min(max, Math.max(min, rounded));
  };

  const commitDraftOrFallback = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      onCommit(fallbackValue ?? clampValue(value));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      onCommit(fallbackValue ?? clampValue(value));
      return;
    }
    onCommit(clampValue(parsed));
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      disabled={disabled}
      value={displayValue}
      onFocus={() => setDraft(String(value))}
      onChange={(e) => {
        const nextText = e.target.value;
        if (nextText !== "" && !/^[0-9]+$/.test(nextText)) return;
        setDraft(nextText);
        if (nextText === "") return;
        const parsed = Number(nextText);
        if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
          onCommit(Math.round(parsed));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const current =
            draft !== null && draft !== "" ? Number(draft) : value;
          const delta = e.key === "ArrowUp" ? step : -step;
          const next = clampValue(current + delta);
          setDraft(String(next));
          onCommit(next);
        }
      }}
      onBlur={() => {
        if (draft === null) return;
        const raw = draft;
        setDraft(null);
        commitDraftOrFallback(raw);
      }}
      className={className}
    />
  );
}
