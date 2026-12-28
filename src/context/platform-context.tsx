"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { INITIAL_PLATFORM_STATE } from "@/data/seed";
import {
  clearPlatformState,
  loadPlatformState,
  savePlatformState,
  syncProviderStatusAndModels,
} from "@/lib/storage";
import type {
  ActivityEvent,
  MCPToolSummary,
  PlatformState,
} from "@/types/platform";

const DEFAULT_GITHUB_AGENT_MCP_TOOLS = [
  "get_me",
  "search_repositories",
  "get_file_contents",
  "list_issues",
  "search_issues",
];

interface PlatformContextValue {
  state: PlatformState;
  isHydrated: boolean;
  setState: React.Dispatch<React.SetStateAction<PlatformState>>;
  addActivity: (event: Omit<ActivityEvent, "id" | "timestamp">) => void;
  resetDemoState: () => void;
}

let clientStateCache: PlatformState | null = null;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getClientSnapshot(): PlatformState {
  if (clientStateCache === null) {
    clientStateCache = loadPlatformState();
  }
  return clientStateCache;
}

function getServerSnapshot(): PlatformState {
  return INITIAL_PLATFORM_STATE;
}

const emptySubscribe = () => () => {};

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const state = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot
  );
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const setState: React.Dispatch<React.SetStateAction<PlatformState>> =
    useCallback((updater) => {
      const current = getClientSnapshot();
      const next =
        typeof updater === "function"
          ? (updater as (prev: PlatformState) => PlatformState)(current)
          : updater;
      clientStateCache = next;
      savePlatformState(next);
      emitChange();
    }, []);

  const addActivity = useCallback(
    (event: Omit<ActivityEvent, "id" | "timestamp">) => {
      const entry: ActivityEvent = {
        ...event,
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        activities: [entry, ...prev.activities].slice(0, 50),
      }));
    },
    [setState]
  );

  const autoConnectedMcpRef = useRef(false);

  const syncEnvironmentConnections = useCallback(
    async (isCancelled: () => boolean) => {
      try {
        const provRes = await fetch("/api/providers");
        if (provRes.ok && !isCancelled()) {
          const data = (await provRes.json()) as {
            envConfigured?: Record<string, boolean>;
            geminiModels?: string[];
            cerebrasModels?: string[];
          } | null;
          if (data?.envConfigured && !isCancelled()) {
            const envMap = data.envConfigured;
            setState((prev) =>
              syncProviderStatusAndModels(
                prev,
                envMap,
                data.geminiModels,
                data.cerebrasModels
              )
            );
          }
        }
      } catch {
        // Ignore transient network errors during initial env status check
      }

      if (autoConnectedMcpRef.current || isCancelled()) return;

      const snapshot = getClientSnapshot();
      const githubServer = snapshot.mcpServers.find((s) => s.isGenuineGitHub);
      if (
        !githubServer ||
        githubServer.status !== "disconnected" ||
        githubServer.discoveredTools.length > 0
      ) {
        return;
      }

      try {
        const statusRes = await fetch("/api/mcp/status");
        if (!statusRes.ok || isCancelled()) return;
        const statusData = (await statusRes.json()) as {
          githubTokenConfigured?: boolean;
        } | null;
        if (!statusData?.githubTokenConfigured || isCancelled()) return;

        autoConnectedMcpRef.current = true;
        const connectRes = await fetch("/api/mcp/connect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: githubServer.endpoint,
            transport: githubServer.transport,
            isGenuineGitHub: true,
            readOnly: true,
          }),
        });
        if (!connectRes.ok || isCancelled()) return;

        const connData = (await connectRes.json()) as {
          ok?: boolean;
          serverInfo?: { name?: string; version?: string };
          discoveredTools?: MCPToolSummary[];
        };
        if (!connData?.ok || isCancelled()) return;

        const tools = Array.isArray(connData.discoveredTools)
          ? connData.discoveredTools
          : [];
        const defaultAgentMcpTools = DEFAULT_GITHUB_AGENT_MCP_TOOLS.filter(
          (name) => tools.some((t) => t.name === name)
        );

        setState((prev) => ({
          ...prev,
          mcpServers: prev.mcpServers.map((s) =>
            s.id === githubServer.id
              ? {
                  ...s,
                  status: "connected",
                  lastCheckedAt: new Date().toISOString(),
                  lastError: undefined,
                  serverInfo: connData.serverInfo,
                  discoveredTools: tools,
                }
              : s
          ),
          agents: prev.agents.map((agent) =>
            agent.id === "agent-repo-analyst" &&
            agent.assignedMcpTools.length === 0 &&
            defaultAgentMcpTools.length > 0
              ? { ...agent, assignedMcpTools: defaultAgentMcpTools }
              : agent
          ),
        }));
      } catch {
        // Ignore transient network errors during startup MCP sync
      }
    },
    [setState]
  );

  const resetDemoState = useCallback(() => {
    clearPlatformState();
    autoConnectedMcpRef.current = false;
    clientStateCache = INITIAL_PLATFORM_STATE;
    emitChange();
    void syncEnvironmentConnections(() => false);
  }, [syncEnvironmentConnections]);

  useEffect(() => {
    let cancelled = false;
    void syncEnvironmentConnections(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [syncEnvironmentConnections]);

  return (
    <PlatformContext.Provider
      value={{ state, isHydrated, setState, addActivity, resetDemoState }}
    >
      {children}
    </PlatformContext.Provider>
  );
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) {
    throw new Error("usePlatform must be used within a PlatformProvider");
  }
  return ctx;
}
