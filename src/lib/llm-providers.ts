import { estimateTokenCount } from "@/lib/rate-limiter";
import {
  resolveCredential,
  type CredentialProviderId,
  type SessionCredentialsMap,
} from "@/lib/session-credentials";
import type { ProviderId } from "@/types/platform";

export interface ChatMessageInput {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface LLMCompletionRequest {
  providerId: ProviderId;
  model: string;
  messages: ChatMessageInput[];
  systemPrompt?: string;
  maxOutputTokens: number;
  temperature: number;
  sessionCreds?: SessionCredentialsMap;
}

export interface LLMCompletionResponse {
  reply: string;
  providerId: ProviderId;
  model: string;
  isSimulated: boolean;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  latencyMs: number;
}

export class ProviderError extends Error {
  status: number;
  code: string;
  hint?: string;

  constructor(
    message: string,
    status = 500,
    code = "PROVIDER_ERROR",
    hint?: string
  ) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

export interface ProviderStatusSummary {
  configured: boolean;
  source: "session" | "env" | "simulated" | null;
}

export const LIVE_PROVIDER_IDS = new Set<string>([
  "gemini",
  "cerebras",
  "openrouter",
  "mistral",
  "openai",
  "ollama",
]);

/** Returns true when providerId is backed by a live inference adapter. */
export function isLiveProviderId(providerId: string): boolean {
  return LIVE_PROVIDER_IDS.has(providerId);
}

export function getProviderEnvStatus(
  sessionCreds: SessionCredentialsMap = {}
): Record<string, ProviderStatusSummary> {
  const liveIds: CredentialProviderId[] = [
    "gemini",
    "cerebras",
    "openrouter",
    "mistral",
    "openai",
    "ollama",
  ];
  const result: Record<string, ProviderStatusSummary> = {
    demo: { configured: true, source: "simulated" },
    anthropic: { configured: false, source: "simulated" },
    "azure-openai": { configured: false, source: "simulated" },
  };

  for (const id of liveIds) {
    const resolved = resolveCredential(id, sessionCreds);
    result[id] = {
      configured: Boolean(resolved.value),
      source: resolved.source,
    };
  }
  return result;
}

function buildSimulatedReply(
  req: LLMCompletionRequest,
  lastUserMessage: string
): string {
  const lower = lastUserMessage.toLowerCase();
  const label =
    req.providerId === "demo"
      ? "Demo Mode (Simulated)"
      : `${req.providerId} (Simulated Preview)`;

  if (lower.includes("ord-") || lower.includes("order")) {
    return `[${label} · ${req.model}]\n\nI checked the workspace order preview:\n• Order Reference: ORD-1042\n• Status: In Transit (Express Courier)\n• Estimated Delivery: Tomorrow by 18:00\n\nNote: This is a simulated Playground response (Max Output Budget: ${req.maxOutputTokens} tokens).`;
  }

  if (lower.includes("mcp")) {
    return `[${label} · ${req.model}]\n\nModel Context Protocol (MCP) lets agents discover and call external tools securely over a standardized handshake.\n\nGitHub MCP Server is configured at https://api.githubcopilot.com/mcp/ and exposes live repository tools once connected in MCP Servers.\n\n(Simulated response · Output limit applied: ${req.maxOutputTokens} tokens)`;
  }

  if (lower.includes("gemini") || lower.includes("openrouter")) {
    return `[${label} · ${req.model}]\n\nComparison summary:\n• Google Gemini: Connect your Google AI Studio key in Models / Providers; Flash-Lite models keep token usage low.\n• OpenRouter: Unified multi-model gateway supporting GPT, Claude, Llama, and Qwen.\n\nTip: Paste any free API key in Models / Providers → Configure to switch from Demo Mode to live replies.`;
  }

  return `[${label} · ${req.model}]\n\nSimulated reply to: "${lastUserMessage.slice(0, 140)}${lastUserMessage.length > 140 ? "..." : ""}"\n\nApplied runtime configuration:\n• Max Output Tokens: ${req.maxOutputTokens}\n• Temperature: ${req.temperature.toFixed(1)}\n• Conversation turns: ${req.messages.length}\n\nTo receive live model responses, connect a Gemini, Cerebras, OpenRouter, Mistral, OpenAI, or Ollama endpoint in Models / Providers.`;
}

function wrapFetchTimeout(label: string, err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;
  const isTimeout =
    err instanceof Error &&
    (err.name === "TimeoutError" || err.name === "AbortError");
  if (isTimeout) {
    return new ProviderError(
      `${label} request timed out before returning a response.`,
      504,
      "UPSTREAM_ERROR",
      "Check connectivity or allow Auto-Fallback to handle slow or overloaded models."
    );
  }
  const detail = err instanceof Error ? err.message : "Network error";
  return new ProviderError(
    `${label} connection failed: ${detail}`,
    502,
    "UPSTREAM_ERROR"
  );
}

const EXCLUDED_GEMINI_MODEL_PATTERN =
  /(embedding|imagen|veo|tts|aqa|robotics|computer-use|deep-research|audio|image|live|gemma)/i;

function scoreGeminiModel(id: string): number {
  const lower = id.toLowerCase();
  if (lower.includes("flash-lite") && lower.includes("3.")) return 0;
  if (lower === "gemini-flash-lite-latest") return 1;
  if (lower.includes("flash-lite")) return 2;
  if (lower.includes("flash") && lower.includes("3.")) return 3;
  if (lower === "gemini-flash-latest") return 4;
  if (lower.includes("flash") && !lower.includes("pro")) return 5;
  return 6;
}

export async function discoverGeminiModels(apiKey: string): Promise<{
  ok: boolean;
  status: number;
  models: string[];
}> {
  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
      {
        headers: { "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!res.ok) {
      return { ok: false, status: res.status, models: [] };
    }
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    const filtered = (data.models ?? [])
      .filter((m) =>
        m.supportedGenerationMethods?.includes("generateContent")
      )
      .map((m) => (m.name ?? "").replace(/^models\//, "").trim())
      .filter(
        (id) =>
          id.startsWith("gemini-") && !EXCLUDED_GEMINI_MODEL_PATTERN.test(id)
      );

    const unique = Array.from(new Set(filtered)).sort(
      (a, b) => scoreGeminiModel(a) - scoreGeminiModel(b) || b.localeCompare(a)
    );
    return { ok: true, status: 200, models: unique.slice(0, 10) };
  } catch {
    return { ok: false, status: 0, models: [] };
  }
}

export async function fetchConfiguredGeminiModels(
  sessionCreds: SessionCredentialsMap = {}
): Promise<string[] | undefined> {
  const { value: apiKey } = resolveCredential("gemini", sessionCreds);
  if (!apiKey) return undefined;
  const discovered = await discoverGeminiModels(apiKey);
  return discovered.ok && discovered.models.length > 0
    ? discovered.models
    : undefined;
}

/** Discovers currently active models for a configured Cerebras key. */
export async function fetchConfiguredCerebrasModels(
  sessionCreds: SessionCredentialsMap = {}
): Promise<string[] | undefined> {
  const { value: apiKey } = resolveCredential("cerebras", sessionCreds);
  if (!apiKey) return undefined;
  try {
    const res = await fetch(OPENAI_COMPAT_PROVIDERS.cerebras.verifyEndpoint, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return undefined;
    const payload = (await res.json().catch(() => null)) as {
      data?: Array<{ id?: string }>;
    } | null;
    const list = (payload?.data ?? [])
      .map((m) => (typeof m.id === "string" ? m.id.trim() : ""))
      .filter((id) => id.length > 0);
    return list.length > 0 ? Array.from(new Set(list)) : undefined;
  } catch {
    return undefined;
  }
}

function buildGeminiPayload(req: LLMCompletionRequest): {
  apiKey: string;
  body: Record<string, unknown>;
} {
  const { value: apiKey } = resolveCredential(
    "gemini",
    req.sessionCreds ?? {}
  );
  if (!apiKey) {
    throw new ProviderError(
      "Google Gemini API key is not configured.",
      400,
      "MISSING_API_KEY",
      "Open Models / Providers → Configure on Google Gemini to paste your free Google AI Studio key, or switch to Demo Mode."
    );
  }

  const contents = req.messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      maxOutputTokens: req.maxOutputTokens,
      temperature: req.temperature,
    },
  };

  if (req.systemPrompt?.trim()) {
    body.systemInstruction = {
      parts: [{ text: req.systemPrompt.trim() }],
    };
  }

  return { apiKey, body };
}

async function throwGeminiHttpError(
  response: Response,
  activeModel: string
): Promise<never> {
  const errText = await response.text().catch(() => "");
  if (response.status === 429) {
    throw new ProviderError(
      "Gemini rate limit or token quota exceeded (HTTP 429).",
      429,
      "QUOTA_EXCEEDED",
      "Try Gemini Flash-Lite, lower Max Output Tokens, enable Auto-Fallback, or switch to OpenRouter / Demo Mode."
    );
  }
  if (response.status === 401 || response.status === 403) {
    throw new ProviderError(
      "Gemini API rejected the configured key (unauthorized).",
      response.status,
      "UNAUTHORIZED",
      "Re-verify your Google AI Studio API key in Models / Providers."
    );
  }
  if (response.status === 404) {
    throw new ProviderError(
      `Gemini model "${activeModel}" was not found (HTTP 404).`,
      404,
      "UPSTREAM_ERROR",
      "Open Models / Providers → Test Connection on Google Gemini to refresh active models for your API key."
    );
  }
  throw new ProviderError(
    `Gemini API error (HTTP ${response.status})${errText ? `: ${errText.slice(0, 180)}` : ""}`,
    response.status,
    "UPSTREAM_ERROR"
  );
}

async function fetchGeminiWithAutoRecovery(
  apiKey: string,
  requestedModel: string,
  body: Record<string, unknown>,
  stream: boolean
): Promise<{ response: Response; activeModel: string }> {
  const action = stream ? "streamGenerateContent?alt=sse" : "generateContent";
  const invoke = async (targetModel: string) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      targetModel
    )}:${action}`;
    try {
      return await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(stream ? 45_000 : 25_000),
      });
    } catch (err) {
      throw wrapFetchTimeout("Gemini", err);
    }
  };

  let activeModel = requestedModel;
  let response = await invoke(activeModel);

  // If the saved/legacy Gemini model ID returned 404, discover active models and retry
  if (response.status === 404) {
    const discovered = await discoverGeminiModels(apiKey);
    const candidates = discovered.models.filter((m) => m !== activeModel);
    for (const candidate of candidates.slice(0, 2)) {
      const retryRes = await invoke(candidate);
      if (retryRes.ok || retryRes.status !== 404) {
        activeModel = candidate;
        response = retryRes;
        break;
      }
    }
  }

  if (!response.ok) {
    await throwGeminiHttpError(response, activeModel);
  }

  return { response, activeModel };
}

async function callGemini(req: LLMCompletionRequest): Promise<{
  reply: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}> {
  const { apiKey, body } = buildGeminiPayload(req);
  const { response, activeModel } = await fetchGeminiWithAutoRecovery(
    apiKey,
    req.model,
    body,
    false
  );

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
    };
  };
  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();

  if (!text) {
    throw new ProviderError(
      "Gemini returned an empty completion.",
      502,
      "EMPTY_RESPONSE"
    );
  }

  return {
    reply: text,
    model: activeModel,
    inputTokens: data.usageMetadata?.promptTokenCount,
    outputTokens: data.usageMetadata?.candidatesTokenCount,
  };
}

async function streamGemini(
  req: LLMCompletionRequest,
  onDelta: (chunk: string) => void
): Promise<{
  reply: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}> {
  const { apiKey, body } = buildGeminiPayload(req);
  const { response, activeModel } = await fetchGeminiWithAutoRecovery(
    apiKey,
    req.model,
    body,
    true
  );

  if (!response.body) {
    throw new ProviderError("Gemini stream body missing.", 502, "EMPTY_RESPONSE");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";
  let inputTokens: number | undefined;
  let outputTokens: number | undefined;

  const processLine = (line: string) => {
    if (!line.startsWith("data:")) return;
    const raw = line.slice(5).trim();
    if (!raw || raw === "[DONE]") return;
    try {
      const parsed = JSON.parse(raw) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
        };
      };
      const delta =
        parsed.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("") ?? "";
      if (delta) {
        fullText += delta;
        onDelta(delta);
      }
      if (parsed.usageMetadata?.promptTokenCount !== undefined) {
        inputTokens = parsed.usageMetadata.promptTokenCount;
      }
      if (parsed.usageMetadata?.candidatesTokenCount !== undefined) {
        outputTokens = parsed.usageMetadata.candidatesTokenCount;
      }
    } catch {
      // Ignore partial SSE lines
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) processLine(line);
    }
    buffer += decoder.decode();
    for (const line of buffer.split(/\r?\n/)) processLine(line);
  } catch (err) {
    throw wrapFetchTimeout("Gemini", err);
  }

  const clean = fullText.trim();
  if (!clean) {
    throw new ProviderError(
      "Gemini returned an empty completion.",
      502,
      "EMPTY_RESPONSE"
    );
  }

  return { reply: clean, model: activeModel, inputTokens, outputTokens };
}

type OpenAICompatProviderId = "openrouter" | "openai" | "mistral" | "cerebras";

const OPENAI_COMPAT_PROVIDERS: Record<
  OpenAICompatProviderId,
  {
    label: string;
    chatEndpoint: string;
    verifyEndpoint: string;
    discoverModels?: boolean;
    extraHeaders?: Record<string, string>;
  }
> = {
  cerebras: {
    label: "Cerebras",
    chatEndpoint: "https://api.cerebras.ai/v1/chat/completions",
    verifyEndpoint: "https://api.cerebras.ai/v1/models",
    discoverModels: true,
  },
  openrouter: {
    label: "OpenRouter",
    chatEndpoint: "https://openrouter.ai/api/v1/chat/completions",
    verifyEndpoint: "https://openrouter.ai/api/v1/auth/key",
    extraHeaders: {
      "HTTP-Referer": "https://aether-ai-platform.vercel.app",
      "X-Title": "Aether AI Control Plane",
    },
  },
  openai: {
    label: "OpenAI",
    chatEndpoint: "https://api.openai.com/v1/chat/completions",
    verifyEndpoint: "https://api.openai.com/v1/models",
  },
  mistral: {
    label: "Mistral AI",
    chatEndpoint: "https://api.mistral.ai/v1/chat/completions",
    verifyEndpoint: "https://api.mistral.ai/v1/models",
  },
};

function isOpenAICompatProviderId(id: string): id is OpenAICompatProviderId {
  return id in OPENAI_COMPAT_PROVIDERS;
}

function prepareOpenAICompatibleRequest(
  req: LLMCompletionRequest,
  providerId: OpenAICompatProviderId,
  stream: boolean
) {
  const { value: apiKey } = resolveCredential(
    providerId,
    req.sessionCreds ?? {}
  );
  const config = OPENAI_COMPAT_PROVIDERS[providerId];
  const label = config.label;

  if (!apiKey) {
    throw new ProviderError(
      `${label} API key is not configured.`,
      400,
      "MISSING_API_KEY",
      `Open Models / Providers → Configure on ${label} to connect your API key, or switch to Demo Mode.`
    );
  }

  const messages: ChatMessageInput[] = [];
  if (req.systemPrompt?.trim()) {
    messages.push({ role: "system", content: req.systemPrompt.trim() });
  }
  messages.push(...req.messages.filter((m) => m.role !== "system"));

  const endpoint = config.chatEndpoint;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
    ...config.extraHeaders,
  };

  // Keep reasoning brief on gpt-oss models so short output caps return full text replies
  const isCerebrasGptOss =
    providerId === "cerebras" && req.model.toLowerCase().startsWith("gpt-oss");

  const body = JSON.stringify({
    model: req.model,
    messages,
    max_tokens: req.maxOutputTokens,
    temperature: req.temperature,
    ...(isCerebrasGptOss ? { reasoning_effort: "low" } : {}),
    ...(stream ? { stream: true } : {}),
  });

  return { label, endpoint, headers, body };
}

async function throwOpenAIHttpError(
  response: Response,
  label: string
): Promise<never> {
  const errText = await response.text().catch(() => "");
  const cleanDetail = errText.replace(/\s+/g, " ").trim().slice(0, 140);
  if (response.status === 429 || response.status === 402) {
    const reason =
      response.status === 402
        ? "credits or quota exhausted (HTTP 402)"
        : "rate limit exceeded (HTTP 429)";
    throw new ProviderError(
      `${label} ${reason}${cleanDetail ? `: ${cleanDetail}` : "."}`,
      response.status,
      "QUOTA_EXCEEDED",
      `Try a :free model, enable Auto-Fallback, or switch to Demo Mode.`
    );
  }
  if (response.status === 401 || response.status === 403) {
    throw new ProviderError(
      `${label} rejected the configured API key.`,
      response.status,
      "UNAUTHORIZED",
      `Check your ${label} API key in Models / Providers.`
    );
  }
  throw new ProviderError(
    `${label} error (HTTP ${response.status})${cleanDetail ? `: ${cleanDetail}` : ""}`,
    response.status,
    "UPSTREAM_ERROR"
  );
}

/** Retries Mistral 1-RPS transient 429 responses once before triggering fallback. */
async function fetchOpenAICompatWithRetry(params: {
  providerId: OpenAICompatProviderId;
  label: string;
  endpoint: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
}): Promise<Response> {
  const doFetch = async () => {
    try {
      return await fetch(params.endpoint, {
        method: "POST",
        headers: params.headers,
        body: params.body,
        signal: AbortSignal.timeout(params.timeoutMs),
      });
    } catch (err) {
      throw wrapFetchTimeout(params.label, err);
    }
  };

  let response = await doFetch();
  if (params.providerId === "mistral" && response.status === 429) {
    const retryAfterSec = Number(response.headers.get("retry-after"));
    const waitMs =
      Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? Math.min(Math.max(retryAfterSec * 1000, 1000), 2500)
        : 1250;
    await new Promise((r) => setTimeout(r, waitMs));
    response = await doFetch();
  }
  return response;
}

async function callOpenAICompatible(
  req: LLMCompletionRequest,
  providerId: OpenAICompatProviderId
): Promise<{
  reply: string;
  inputTokens?: number;
  outputTokens?: number;
}> {
  const { label, endpoint, headers, body } = prepareOpenAICompatibleRequest(
    req,
    providerId,
    false
  );

  const response = await fetchOpenAICompatWithRetry({
    providerId,
    label,
    endpoint,
    headers,
    body,
    timeoutMs: 25_000,
  });

  if (!response.ok) {
    await throwOpenAIHttpError(response, label);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const reply = data.choices?.[0]?.message?.content?.trim();
  if (!reply) {
    throw new ProviderError(
      `${label} returned an empty completion.`,
      502,
      "EMPTY_RESPONSE"
    );
  }

  return {
    reply,
    inputTokens: data.usage?.prompt_tokens,
    outputTokens: data.usage?.completion_tokens,
  };
}

async function streamOpenAICompatible(
  req: LLMCompletionRequest,
  providerId: OpenAICompatProviderId,
  onDelta: (chunk: string) => void
): Promise<{
  reply: string;
  inputTokens?: number;
  outputTokens?: number;
}> {
  const { label, endpoint, headers, body } = prepareOpenAICompatibleRequest(
    req,
    providerId,
    true
  );

  const response = await fetchOpenAICompatWithRetry({
    providerId,
    label,
    endpoint,
    headers,
    body,
    timeoutMs: 45_000,
  });

  if (!response.ok) {
    await throwOpenAIHttpError(response, label);
  }
  if (!response.body) {
    throw new ProviderError(`${label} stream body missing.`, 502, "EMPTY_RESPONSE");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";
  let inputTokens: number | undefined;
  let outputTokens: number | undefined;

  const processLine = (line: string) => {
    if (!line.startsWith("data:")) return;
    const raw = line.slice(5).trim();
    if (!raw || raw === "[DONE]") return;
    try {
      const parsed = JSON.parse(raw) as {
        choices?: Array<{ delta?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const delta = parsed.choices?.[0]?.delta?.content ?? "";
      if (delta) {
        fullText += delta;
        onDelta(delta);
      }
      if (parsed.usage?.prompt_tokens !== undefined) {
        inputTokens = parsed.usage.prompt_tokens;
      }
      if (parsed.usage?.completion_tokens !== undefined) {
        outputTokens = parsed.usage.completion_tokens;
      }
    } catch {
      // Skip malformed partial frame
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) processLine(line);
    }
    buffer += decoder.decode();
    for (const line of buffer.split(/\r?\n/)) processLine(line);
  } catch (err) {
    throw wrapFetchTimeout(label, err);
  }

  const clean = fullText.trim();
  if (!clean) {
    throw new ProviderError(
      `${label} returned an empty completion.`,
      502,
      "EMPTY_RESPONSE"
    );
  }

  return { reply: clean, inputTokens, outputTokens };
}

function prepareOllamaRequest(req: LLMCompletionRequest, stream: boolean) {
  const { value: rawBaseUrl } = resolveCredential(
    "ollama",
    req.sessionCreds ?? {}
  );
  if (!rawBaseUrl) {
    throw new ProviderError(
      "Local/Tunneled Ollama URL is not configured.",
      400,
      "MISSING_BASE_URL",
      "Configure Ollama URL in Models / Providers (e.g. http://localhost:11434 locally or your secured tunnel URL)."
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawBaseUrl);
  } catch {
    throw new ProviderError(
      "Ollama URL is not a valid URL.",
      400,
      "INVALID_URL"
    );
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new ProviderError(
      "Ollama URL must use http or https.",
      400,
      "INVALID_URL"
    );
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const authToken = process.env.OLLAMA_AUTH_TOKEN?.trim();
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const messages: ChatMessageInput[] = [];
  if (req.systemPrompt?.trim()) {
    messages.push({ role: "system", content: req.systemPrompt.trim() });
  }
  messages.push(...req.messages.filter((m) => m.role !== "system"));

  const endpoint = `${parsedUrl.origin}/api/chat`;
  const body = JSON.stringify({
    model: req.model,
    messages,
    stream,
    options: {
      num_predict: req.maxOutputTokens,
      temperature: req.temperature,
    },
  });

  return { endpoint, headers, body };
}

async function throwOllamaHttpError(
  response: Response,
  model: string
): Promise<never> {
  const errText = await response.text().catch(() => "");
  const cleanErr = errText.slice(0, 180).trim();
  throw new ProviderError(
    `Ollama endpoint returned HTTP ${response.status}${cleanErr ? `: ${cleanErr}` : ""}.`,
    response.status,
    "UPSTREAM_ERROR",
    response.status === 404
      ? `Verify model "${model}" exists by running "ollama list" on your host.`
      : "Ensure Ollama is running on port 11434 (or via secured tunnel)."
  );
}

async function callOllama(req: LLMCompletionRequest): Promise<{
  reply: string;
  inputTokens?: number;
  outputTokens?: number;
}> {
  const { endpoint, headers, body } = prepareOllamaRequest(req, false);
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(90_000),
    });
  } catch (err) {
    throw wrapFetchTimeout("Ollama", err);
  }

  if (!response.ok) {
    await throwOllamaHttpError(response, req.model);
  }

  const data = (await response.json()) as {
    message?: { content?: string };
    prompt_eval_count?: number;
    eval_count?: number;
  };
  const reply = data.message?.content?.trim();
  if (!reply) {
    throw new ProviderError(
      "Ollama returned an empty completion.",
      502,
      "EMPTY_RESPONSE"
    );
  }
  return {
    reply,
    inputTokens:
      typeof data.prompt_eval_count === "number"
        ? data.prompt_eval_count
        : undefined,
    outputTokens:
      typeof data.eval_count === "number" ? data.eval_count : undefined,
  };
}

async function streamOllama(
  req: LLMCompletionRequest,
  onDelta: (chunk: string) => void
): Promise<{
  reply: string;
  inputTokens?: number;
  outputTokens?: number;
}> {
  const { endpoint, headers, body } = prepareOllamaRequest(req, true);
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(120_000),
    });
  } catch (err) {
    throw wrapFetchTimeout("Ollama", err);
  }

  if (!response.ok) {
    await throwOllamaHttpError(response, req.model);
  }
  if (!response.body) {
    throw new ProviderError("Ollama stream body missing.", 502, "EMPTY_RESPONSE");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";
  let inputTokens: number | undefined;
  let outputTokens: number | undefined;

  const processNdjson = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const data = JSON.parse(trimmed) as {
        message?: { content?: string };
        done?: boolean;
        prompt_eval_count?: number;
        eval_count?: number;
      };
      const delta = data.message?.content ?? "";
      if (delta) {
        fullText += delta;
        onDelta(delta);
      }
      if (data.done) {
        if (typeof data.prompt_eval_count === "number") {
          inputTokens = data.prompt_eval_count;
        }
        if (typeof data.eval_count === "number") {
          outputTokens = data.eval_count;
        }
      }
    } catch {
      // Ignore partial NDJSON lines
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) processNdjson(line);
    }
    buffer += decoder.decode();
    for (const line of buffer.split(/\r?\n/)) processNdjson(line);
  } catch (err) {
    throw wrapFetchTimeout("Ollama", err);
  }

  const clean = fullText.trim();
  if (!clean) {
    throw new ProviderError(
      "Ollama returned an empty completion.",
      502,
      "EMPTY_RESPONSE"
    );
  }
  return { reply: clean, inputTokens, outputTokens };
}

export async function streamProviderChat(
  req: LLMCompletionRequest,
  onDelta: (chunk: string) => void
): Promise<LLMCompletionResponse> {
  const startedAt = Date.now();
  const promptText = req.messages.map((m) => m.content).join("\n");
  const estimatedInputTokens = estimateTokenCount(
    `${req.systemPrompt ?? ""}\n${promptText}`
  );

  if (!isLiveProviderId(req.providerId)) {
    const lastUser =
      [...req.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const reply = buildSimulatedReply(req, lastUser);
    const words = reply.split(/(?<=\s+)/);
    for (let i = 0; i < words.length; i += 3) {
      onDelta(words.slice(i, i + 3).join(""));
      await new Promise((r) => setTimeout(r, 12));
    }
    const outputTokens = estimateTokenCount(reply);
    return {
      reply,
      providerId: req.providerId,
      model: req.model,
      isSimulated: true,
      usage: {
        inputTokens: estimatedInputTokens,
        outputTokens,
        totalTokens: estimatedInputTokens + outputTokens,
      },
      latencyMs: Date.now() - startedAt,
    };
  }

  if (req.providerId === "gemini") {
    const result = await streamGemini(req, onDelta);
    const inputTokens = result.inputTokens ?? estimatedInputTokens;
    const outputTokens =
      result.outputTokens ?? estimateTokenCount(result.reply);
    return {
      reply: result.reply,
      providerId: "gemini",
      model: result.model,
      isSimulated: false,
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
      },
      latencyMs: Date.now() - startedAt,
    };
  }

  if (isOpenAICompatProviderId(req.providerId)) {
    const result = await streamOpenAICompatible(req, req.providerId, onDelta);
    const inputTokens = result.inputTokens ?? estimatedInputTokens;
    const outputTokens = result.outputTokens ?? estimateTokenCount(result.reply);
    return {
      reply: result.reply,
      providerId: req.providerId,
      model: req.model,
      isSimulated: false,
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
      },
      latencyMs: Date.now() - startedAt,
    };
  }

  const result = await streamOllama(req, onDelta);
  const inputTokens = result.inputTokens ?? estimatedInputTokens;
  const outputTokens = result.outputTokens ?? estimateTokenCount(result.reply);
  return {
    reply: result.reply,
    providerId: "ollama",
    model: req.model,
    isSimulated: false,
    usage: {
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
    },
    latencyMs: Date.now() - startedAt,
  };
}

export async function runProviderChat(
  req: LLMCompletionRequest
): Promise<LLMCompletionResponse> {
  const startedAt = Date.now();
  const promptText = req.messages.map((m) => m.content).join("\n");
  const estimatedInputTokens = estimateTokenCount(
    `${req.systemPrompt ?? ""}\n${promptText}`
  );

  if (!isLiveProviderId(req.providerId)) {
    const lastUser =
      [...req.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const reply = buildSimulatedReply(req, lastUser);
    const outputTokens = estimateTokenCount(reply);
    return {
      reply,
      providerId: req.providerId,
      model: req.model,
      isSimulated: true,
      usage: {
        inputTokens: estimatedInputTokens,
        outputTokens,
        totalTokens: estimatedInputTokens + outputTokens,
      },
      latencyMs: Math.max(85, Date.now() - startedAt + 120),
    };
  }

  if (req.providerId === "gemini") {
    const result = await callGemini(req);
    const inputTokens = result.inputTokens ?? estimatedInputTokens;
    const outputTokens =
      result.outputTokens ?? estimateTokenCount(result.reply);
    return {
      reply: result.reply,
      providerId: "gemini",
      model: result.model,
      isSimulated: false,
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
      },
      latencyMs: Date.now() - startedAt,
    };
  }

  if (isOpenAICompatProviderId(req.providerId)) {
    const result = await callOpenAICompatible(req, req.providerId);
    const inputTokens = result.inputTokens ?? estimatedInputTokens;
    const outputTokens = result.outputTokens ?? estimateTokenCount(result.reply);
    return {
      reply: result.reply,
      providerId: req.providerId,
      model: req.model,
      isSimulated: false,
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
      },
      latencyMs: Date.now() - startedAt,
    };
  }

  const result = await callOllama(req);
  const inputTokens = result.inputTokens ?? estimatedInputTokens;
  const outputTokens = result.outputTokens ?? estimateTokenCount(result.reply);
  return {
    reply: result.reply,
    providerId: "ollama",
    model: req.model,
    isSimulated: false,
    usage: {
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
    },
    latencyMs: Date.now() - startedAt,
  };
}

export async function testProviderConnection(
  providerId: ProviderId,
  model?: string,
  sessionCreds: SessionCredentialsMap = {},
  overrideCredential?: string
): Promise<{
  ok: boolean;
  isSimulated: boolean;
  latencyMs: number;
  message: string;
  availableModels?: string[];
}> {
  const startedAt = Date.now();

  if (!isLiveProviderId(providerId)) {
    return {
      ok: true,
      isSimulated: true,
      latencyMs: 35,
      message:
        providerId === "demo"
          ? "Simulated Demo Mode engine ready."
          : "Simulated provider card check succeeded (no live API key attached).",
    };
  }

  if (providerId === "gemini") {
    const apiKey =
      overrideCredential?.trim() ||
      resolveCredential("gemini", sessionCreds).value;
    if (!apiKey) {
      return {
        ok: false,
        isSimulated: false,
        latencyMs: Date.now() - startedAt,
        message: "No Gemini API key configured. Paste a Google AI Studio key or set GEMINI_API_KEY.",
      };
    }

    const discovered = await discoverGeminiModels(apiKey);
    if (!discovered.ok) {
      return {
        ok: false,
        isSimulated: false,
        latencyMs: Date.now() - startedAt,
        message:
          discovered.status === 400 ||
          discovered.status === 401 ||
          discovered.status === 403
            ? `Invalid or unauthorized Gemini API key (HTTP ${discovered.status}).`
            : `Gemini check failed (${discovered.status ? `HTTP ${discovered.status}` : "network error"}).`,
      };
    }

    if (discovered.models.length === 0) {
      return {
        ok: false,
        isSimulated: false,
        latencyMs: Date.now() - startedAt,
        message:
          "Gemini key accepted, but no active text-generation models were returned for this project.",
      };
    }

    const targetModel = model?.trim();
    const activeModel =
      targetModel && discovered.models.includes(targetModel)
        ? targetModel
        : discovered.models[0];

    return {
      ok: true,
      isSimulated: false,
      latencyMs: Date.now() - startedAt,
      availableModels: discovered.models,
      message:
        targetModel && !discovered.models.includes(targetModel)
          ? `Connected to Google Gemini · Auto-selected active model "${activeModel}" (${targetModel} unavailable on this key).`
          : `Connected to Google Gemini (${activeModel} · ${discovered.models.length} active models found).`,
    };
  }

  if (isOpenAICompatProviderId(providerId)) {
    const config = OPENAI_COMPAT_PROVIDERS[providerId];
    const apiKey =
      overrideCredential?.trim() ||
      resolveCredential(providerId, sessionCreds).value;
    if (!apiKey) {
      return {
        ok: false,
        isSimulated: false,
        latencyMs: Date.now() - startedAt,
        message: `No ${config.label} API key configured.`,
      };
    }
    const res = await fetch(config.verifyEndpoint, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    let availableModels: string[] | undefined;
    if (res.ok && config.discoverModels) {
      const payload = (await res.json().catch(() => null)) as {
        data?: Array<{ id?: string }>;
      } | null;
      const list = (payload?.data ?? [])
        .map((m) => (typeof m.id === "string" ? m.id.trim() : ""))
        .filter((id) => id.length > 0);
      if (list.length > 0) {
        availableModels = Array.from(new Set(list));
      }
    }
    return {
      ok: res.ok,
      isSimulated: false,
      latencyMs: Date.now() - startedAt,
      ...(availableModels ? { availableModels } : {}),
      message: res.ok
        ? availableModels
          ? `${config.label} API key verified (${availableModels.length} active models found).`
          : `${config.label} API key verified.`
        : `${config.label} rejected API key (HTTP ${res.status}).`,
    };
  }

  const baseUrl =
    overrideCredential?.trim() ||
    resolveCredential("ollama", sessionCreds).value;
  if (!baseUrl) {
    return {
      ok: false,
      isSimulated: false,
      latencyMs: Date.now() - startedAt,
      message: "Ollama URL is not configured.",
    };
  }
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        ok: false,
        isSimulated: false,
        latencyMs: Date.now() - startedAt,
        message: "Ollama URL must start with http:// or https://.",
      };
    }
    const headers: Record<string, string> = {};
    if (process.env.OLLAMA_AUTH_TOKEN?.trim()) {
      headers.Authorization = `Bearer ${process.env.OLLAMA_AUTH_TOKEN.trim()}`;
    }
    const res = await fetch(`${parsed.origin}/api/tags`, {
      headers,
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return {
        ok: false,
        isSimulated: false,
        latencyMs: Date.now() - startedAt,
        message: `Ollama responded with HTTP ${res.status}.`,
      };
    }

    const tagsData = (await res.json().catch(() => null)) as {
      models?: Array<{ name?: string }>;
    } | null;
    const loadedNames = (tagsData?.models ?? [])
      .map((m) => m.name?.trim())
      .filter((name): name is string => Boolean(name));

    if (loadedNames.length === 0) {
      return {
        ok: false,
        isSimulated: false,
        latencyMs: Date.now() - startedAt,
        message:
          "Ollama is running, but no models are installed yet. Create qwen2.5:1.5b via Modelfile first.",
      };
    }

    const targetModel = (model || "qwen2.5:1.5b").trim();
    const matched = loadedNames.find(
      (n) => n === targetModel || n === `${targetModel}:latest`
    );

    if (!matched) {
      return {
        ok: false,
        isSimulated: false,
        latencyMs: Date.now() - startedAt,
        message: `Ollama reachable (${loadedNames.join(", ")}), but "${targetModel}" is not installed yet.`,
      };
    }

    return {
      ok: true,
      isSimulated: false,
      latencyMs: Date.now() - startedAt,
      message: `Ollama reachable · Ready with local model "${matched}" (${loadedNames.length} installed).`,
    };
  } catch {
    return {
      ok: false,
      isSimulated: false,
      latencyMs: Date.now() - startedAt,
      message: "Unable to reach Ollama endpoint (ensure Ollama or tunnel is running).",
    };
  }
}
