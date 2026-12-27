import { useCallback, useSyncExternalStore } from "react";

interface PersistedJsonStore<T> {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => T;
  getServerSnapshot: () => T;
  setValue: (updater: T | ((prev: T) => T)) => void;
  reset: () => void;
}

function createPersistedJsonStore<T>(
  storageKey: string,
  emptyDefault: T,
  sanitize?: (value: T) => T
): PersistedJsonStore<T> {
  let cache: T | null = null;
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const getSnapshot = (): T => {
    if (typeof window === "undefined") return emptyDefault;
    if (cache !== null) return cache;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) {
        cache = emptyDefault;
        return cache;
      }
      const parsed = JSON.parse(raw) as T;
      cache = parsed ?? emptyDefault;
      return cache;
    } catch {
      cache = emptyDefault;
      return cache;
    }
  };

  const setValue = (updater: T | ((prev: T) => T)) => {
    const current = getSnapshot();
    const rawNext =
      typeof updater === "function"
        ? (updater as (prev: T) => T)(current)
        : updater;
    const next = sanitize ? sanitize(rawNext) : rawNext;
    cache = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    }
    emit();
  };

  const reset = () => {
    cache = emptyDefault;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Ignore storage errors
      }
    }
    emit();
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot,
    getServerSnapshot: () => emptyDefault,
    setValue,
    reset,
  };
}

export interface StoredPlaygroundMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  providerName?: string;
  model?: string;
  isSimulated?: boolean;
  fallbackNotice?: string;
  tokensUsed?: number;
  latencyMs?: number;
  timestamp: string;
}

export interface StoredAgentTraceItem {
  id: string;
  kind: "platform" | "mcp";
  toolName: string;
  arguments: Record<string, unknown>;
  ok: boolean;
  output?: unknown;
  error?: string;
  latencyMs: number;
}

export interface StoredAgentChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  model?: string;
  isSimulated?: boolean;
  fallbackNotice?: string;
  trace?: StoredAgentTraceItem[];
  tokensUsed?: number;
  latencyMs?: number;
}

const EMPTY_PLAYGROUND_MSGS: StoredPlaygroundMessage[] = [];
const EMPTY_AGENT_CHATS: Record<string, StoredAgentChatMessage[]> = {};

export const playgroundChatStore =
  createPersistedJsonStore<StoredPlaygroundMessage[]>(
    "ai_platform_demo_playground_chat_v1",
    EMPTY_PLAYGROUND_MSGS,
    (list) => (Array.isArray(list) ? list.slice(-40) : EMPTY_PLAYGROUND_MSGS)
  );

export const agentChatsStore = createPersistedJsonStore<
  Record<string, StoredAgentChatMessage[]>
>(
  "ai_platform_demo_agent_chats_v1",
  EMPTY_AGENT_CHATS,
  (map) => {
    const trimmed: Record<string, StoredAgentChatMessage[]> = {};
    for (const [k, v] of Object.entries(map ?? {})) {
      if (Array.isArray(v) && v.length > 0) {
        trimmed[k] = v.slice(-24);
      }
    }
    return trimmed;
  }
);

export function clearAllPersistedChats(): void {
  playgroundChatStore.reset();
  agentChatsStore.reset();
}

export function usePersistedStore<T>(
  store: PersistedJsonStore<T>
): [T, (updater: T | ((prev: T) => T)) => void] {
  const value = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const setValue = useCallback(
    (updater: T | ((prev: T) => T)) => store.setValue(updater),
    [store]
  );
  return [value, setValue];
}
