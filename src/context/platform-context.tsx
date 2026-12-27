"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
import { INITIAL_PLATFORM_STATE } from "@/data/seed";
import {
  clearPlatformState,
  loadPlatformState,
  savePlatformState,
  syncProviderStatusAndModels,
} from "@/lib/storage";
import type { ActivityEvent, PlatformState } from "@/types/platform";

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

  const resetDemoState = useCallback(() => {
    clearPlatformState();
    clientStateCache = INITIAL_PLATFORM_STATE;
    emitChange();
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/providers")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            envConfigured?: Record<string, boolean>;
            geminiModels?: string[];
          } | null
        ) => {
          if (cancelled || !data?.envConfigured) return;
          const envMap = data.envConfigured;
          setState((prev) =>
            syncProviderStatusAndModels(prev, envMap, data.geminiModels)
          );
        }
      )
      .catch(() => {
        // Ignore transient network errors during initial env status check
      });
    return () => {
      cancelled = true;
    };
  }, [setState]);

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
