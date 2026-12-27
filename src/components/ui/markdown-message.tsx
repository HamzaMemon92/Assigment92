import React from "react";

interface MarkdownMessageProps {
  content: string;
  tone?: "user" | "assistant";
}

function renderInline(text: string, tone: "user" | "assistant"): React.ReactNode[] {
  const tokenPattern =
    /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<)]+|\*[^*\n]+\*)/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    keyIdx += 1;

    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`code-${keyIdx}`}
          className={
            tone === "user"
              ? "rounded bg-white/15 px-1.5 py-0.5 font-mono text-[0.85em] text-white"
              : "rounded border border-[var(--border-muted)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[0.85em] text-indigo-600 dark:text-indigo-300"
          }
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong
          key={`bold-${keyIdx}`}
          className={
            tone === "user"
              ? "font-semibold text-white"
              : "font-semibold text-[var(--text-primary)]"
          }
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("[") && token.includes("](")) {
      const splitIdx = token.indexOf("](");
      const label = token.slice(1, splitIdx);
      const href = token.slice(splitIdx + 2, -1);
      nodes.push(
        <a
          key={`link-${keyIdx}`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={
            tone === "user"
              ? "underline decoration-white/60 hover:decoration-white"
              : "font-medium text-indigo-600 underline decoration-indigo-500/40 hover:decoration-indigo-500 dark:text-indigo-400"
          }
        >
          {label}
        </a>
      );
    } else if (token.startsWith("http://") || token.startsWith("https://")) {
      const cleanUrl = token.replace(/[.,;:!?]+$/, "");
      const trailing = token.slice(cleanUrl.length);
      nodes.push(
        <React.Fragment key={`url-${keyIdx}`}>
          <a
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={
              tone === "user"
                ? "underline decoration-white/60 hover:decoration-white"
                : "break-all font-medium text-indigo-600 underline decoration-indigo-500/40 hover:decoration-indigo-500 dark:text-indigo-400"
            }
          >
            {cleanUrl}
          </a>
          {trailing}
        </React.Fragment>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={`em-${keyIdx}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function renderTextBlocks(
  segment: string,
  tone: "user" | "assistant",
  blockOffset: number
): React.ReactNode[] {
  const lines = segment.split(/\r?\n/);
  const out: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Heading (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      out.push(
        <div
          key={`h-${blockOffset}-${i}`}
          className={`font-semibold tracking-tight ${
            level === 1
              ? "text-base pt-1"
              : level === 2
                ? "text-sm pt-1"
                : "text-[13px] pt-0.5"
          } ${
            tone === "user" ? "text-white" : "text-[var(--text-primary)]"
          }`}
        >
          {renderInline(headingMatch[2], tone)}
        </div>
      );
      i += 1;
      continue;
    }

    // Unordered list (- item or * item or • item)
    if (/^([-*•])\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^([-*•])\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^([-*•])\s+/, ""));
        i += 1;
      }
      out.push(
        <ul
          key={`ul-${blockOffset}-${i}`}
          className="my-1 list-disc space-y-1 pl-5"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, tone)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (1. item)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      out.push(
        <ol
          key={`ol-${blockOffset}-${i}`}
          className="my-1 list-decimal space-y-1 pl-5"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, tone)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (combine adjacent plain lines until blank line or list/heading)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^([-*•]|\d+\.)\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    out.push(
      <p
        key={`p-${blockOffset}-${i}`}
        className="whitespace-pre-wrap leading-relaxed"
      >
        {renderInline(paraLines.join("\n"), tone)}
      </p>
    );
  }

  return out;
}

export function MarkdownMessage({
  content,
  tone = "assistant",
}: MarkdownMessageProps) {
  const parts = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 break-words [overflow-wrap:anywhere] text-[13px] leading-relaxed">
      {parts.map((part, idx) => {
        if (part.startsWith("```") && part.endsWith("```")) {
          const inner = part.slice(3, -3);
          const firstNewline = inner.indexOf("\n");
          const lang =
            firstNewline !== -1 ? inner.slice(0, firstNewline).trim() : "";
          const code =
            firstNewline !== -1 ? inner.slice(firstNewline + 1) : inner;

          return (
            <div
              key={`pre-${idx}`}
              className={
                tone === "user"
                  ? "overflow-hidden rounded-lg border border-white/20 bg-black/25"
                  : "overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
              }
            >
              {lang && (
                <div className="border-b border-[var(--border-muted)] px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  {lang}
                </div>
              )}
              <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed">
                <code>{code.trimEnd()}</code>
              </pre>
            </div>
          );
        }

        if (!part.trim()) return null;
        return (
          <React.Fragment key={`seg-${idx}`}>
            {renderTextBlocks(part, tone, idx)}
          </React.Fragment>
        );
      })}
    </div>
  );
}
