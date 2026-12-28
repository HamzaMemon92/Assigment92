import { INITIAL_PLATFORM_STATE, PLATFORM_STATE_VERSION } from "@/data/seed";
import { clearAllPersistedChats } from "@/lib/chat-store";
import type { PlatformState } from "@/types/platform";

const STORAGE_KEY = "ai_platform_demo_state_v1";

const LEGACY_OPENROUTER_MODELS = new Set([
  "openai/gpt-4o-mini",
  "anthropic/claude-3.5-haiku",
  "meta-llama/llama-3.3-70b-instruct",
  "google/gemini-2.0-flash-001",
  "qwen/qwen-2.5-72b-instruct",
]);

/** Inserts newly added built-in providers without overwriting saved user workspaces. */
function ensureBuiltInProviders(state: PlatformState): PlatformState {
  const existingIds = new Set(state.providers.map((p) => p.id));
  const missing = INITIAL_PLATFORM_STATE.providers.filter(
    (p) => !existingIds.has(p.id)
  );
  if (missing.length === 0) return state;

  const updatedProviders = [...state.providers];
  for (const seeded of missing) {
    const seededIndex = INITIAL_PLATFORM_STATE.providers.findIndex(
      (p) => p.id === seeded.id
    );
    const insertAt = Math.min(seededIndex, updatedProviders.length);
    updatedProviders.splice(insertAt, 0, seeded);
  }
  return { ...state, providers: updatedProviders };
}

function migrateOpenRouterState(state: PlatformState): PlatformState {
  const seededOpenRouter = INITIAL_PLATFORM_STATE.providers.find(
    (p) => p.id === "openrouter"
  );
  if (!seededOpenRouter) return state;

  const existingOpenRouter = state.providers.find((p) => p.id === "openrouter");
  if (!existingOpenRouter) return state;

  const hasLegacyModels = existingOpenRouter.models.some((m) =>
    LEGACY_OPENROUTER_MODELS.has(m)
  );
  const missingDefaultFree = !existingOpenRouter.models.includes(
    seededOpenRouter.defaultModel
  );

  if (!hasLegacyModels && !missingDefaultFree) {
    return state;
  }

  const customExtras = existingOpenRouter.models.filter(
    (m) =>
      !LEGACY_OPENROUTER_MODELS.has(m) &&
      !seededOpenRouter.models.includes(m)
  );
  const nextModels = [...seededOpenRouter.models, ...customExtras];
  const nextDefault = nextModels.includes(existingOpenRouter.defaultModel)
    ? existingOpenRouter.defaultModel
    : seededOpenRouter.defaultModel;

  return {
    ...state,
    providers: state.providers.map((p) =>
      p.id === "openrouter"
        ? { ...p, models: nextModels, defaultModel: nextDefault }
        : p
    ),
    agents: state.agents.map((agent) =>
      agent.providerId === "openrouter" && !nextModels.includes(agent.model)
        ? { ...agent, model: nextDefault }
        : agent
    ),
  };
}

export function loadPlatformState(): PlatformState {
  if (typeof window === "undefined") {
    return INITIAL_PLATFORM_STATE;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return INITIAL_PLATFORM_STATE;
    }
    const parsed = JSON.parse(raw) as Partial<PlatformState>;
    if (!parsed || parsed.version !== PLATFORM_STATE_VERSION) {
      return INITIAL_PLATFORM_STATE;
    }

    const hydrated: PlatformState = {
      ...INITIAL_PLATFORM_STATE,
      ...parsed,
      session: parsed.session
        ? { ...INITIAL_PLATFORM_STATE.session, ...parsed.session }
        : INITIAL_PLATFORM_STATE.session,
      providers: Array.isArray(parsed.providers)
        ? parsed.providers
        : INITIAL_PLATFORM_STATE.providers,
      tools: Array.isArray(parsed.tools)
        ? parsed.tools
        : INITIAL_PLATFORM_STATE.tools,
      mcpServers: Array.isArray(parsed.mcpServers)
        ? parsed.mcpServers
        : INITIAL_PLATFORM_STATE.mcpServers,
      agents: Array.isArray(parsed.agents)
        ? parsed.agents
        : INITIAL_PLATFORM_STATE.agents,
      integrations: Array.isArray(parsed.integrations)
        ? parsed.integrations
        : INITIAL_PLATFORM_STATE.integrations,
      serverConnections: Array.isArray(parsed.serverConnections)
        ? parsed.serverConnections
        : INITIAL_PLATFORM_STATE.serverConnections,
      security: parsed.security
        ? { ...INITIAL_PLATFORM_STATE.security, ...parsed.security }
        : INITIAL_PLATFORM_STATE.security,
      activities: Array.isArray(parsed.activities)
        ? parsed.activities
        : INITIAL_PLATFORM_STATE.activities,
    };
    return migrateOpenRouterState(ensureBuiltInProviders(hydrated));
  } catch {
    return INITIAL_PLATFORM_STATE;
  }
}

export function savePlatformState(state: PlatformState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function clearPlatformState(): void {
  clearAllPersistedChats();
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/** Syncs newly discovered models onto a live provider and updates matching agents if needed. */
export function applyDiscoveredProviderModels(
  prev: PlatformState,
  providerId: string,
  models?: string[]
): PlatformState {
  if (!models || models.length === 0) return prev;
  const preferredModel = models[0];

  return {
    ...prev,
    providers: prev.providers.map((p) => {
      if (p.id !== providerId) return p;
      const merged = Array.from(new Set([...models, ...p.models])).filter((m) =>
        models.includes(m)
      );
      const nextModels = merged.length > 0 ? merged : models;
      const nextDefault = nextModels.includes(p.defaultModel)
        ? p.defaultModel
        : preferredModel;
      return {
        ...p,
        models: nextModels,
        defaultModel: nextDefault,
      };
    }),
    agents: prev.agents.map((agent) =>
      agent.providerId === providerId && !models.includes(agent.model)
        ? { ...agent, model: preferredModel }
        : agent
    ),
  };
}

export function applyDiscoveredGeminiModels(
  prev: PlatformState,
  geminiModels?: string[]
): PlatformState {
  return applyDiscoveredProviderModels(prev, "gemini", geminiModels);
}

export function syncProviderStatusAndModels(
  prev: PlatformState,
  envMap: Record<string, boolean>,
  geminiModels?: string[],
  cerebrasModels?: string[]
): PlatformState {
  const updatedProviders = prev.providers.map((p) => {
    if (p.kind === "simulated") {
      return { ...p, status: "simulated" as const };
    }
    const configured = Boolean(envMap[p.id]);
    return {
      ...p,
      enabled: p.status === "unconfigured" && configured ? true : p.enabled,
      status: configured ? ("ready" as const) : ("unconfigured" as const),
    };
  });

  let nextState: PlatformState = { ...prev, providers: updatedProviders };
  nextState = applyDiscoveredProviderModels(nextState, "gemini", geminiModels);
  nextState = applyDiscoveredProviderModels(
    nextState,
    "cerebras",
    cerebrasModels
  );
  return nextState;
}
