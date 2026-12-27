import React from "react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

interface ModuleShellNoticeProps {
  title: string;
  description: string;
  phaseLabel: string;
  icon: LucideIcon;
  plannedCapabilities: string[];
}

export function ModuleShellNotice({
  title,
  description,
  phaseLabel,
  icon,
  plannedCapabilities,
}: ModuleShellNoticeProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        badge={
          <Badge variant="brand" dot>
            {phaseLabel}
          </Badge>
        }
      />
      <Card>
        <CardContent className="p-6">
          <EmptyState
            icon={icon}
            title={`${title} workspace ready`}
            description="Navigation and persistent state are wired. Interactive controls for this module will be implemented in this scheduled phase."
          />
          <div className="mt-6 border-t border-[var(--border-muted)] pt-5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Planned Capabilities
            </h4>
            <ul className="mt-3 grid gap-2 text-xs text-[var(--text-secondary)] sm:grid-cols-2">
              {plannedCapabilities.map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
