import { NextResponse } from "next/server";
import {
  ProviderError,
  runProviderChat,
  streamProviderChat,
  type ChatMessageInput,
} from "@/lib/llm-providers";
import { createSseResponse } from "@/lib/sse";
import {
  checkRateLimit,
  clampTokenBudgets,
  estimateTokenCount,
} from "@/lib/rate-limiter";
import {
  readSessionCredentials,
  resolveCredential,
} from "@/lib/session-credentials";
import type { ProviderId } from "@/types/platform";

interface ChatRequestPayload {
  providerId?: ProviderId;
  model?: string;
  messages?: ChatMessageInput[];
  systemPrompt?: string;
  maxOutputTokens?: number;
  maxInputTokens?: number;
  maxRequestsPerMinute?: number;
  temperature?: number;
  sessionId?: string;
  autoFallback?: boolean;
  ollamaModel?: string;
  testQuotaFallback?: boolean;
  stream?: boolean;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ChatRequestPayload;

    if (!body?.providerId || !body?.model) {
      return NextResponse.json(
        { error: "providerId and model are required.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return NextResponse.json(
        {
          error: "At least one message is required.",
          code: "EMPTY_MESSAGES",
        },
        { status: 400 }
      );
    }

    const { maxInputTokens, maxOutputTokens } = clampTokenBudgets({
      maxInputTokens: body.maxInputTokens,
      maxOutputTokens: body.maxOutputTokens,
    });

    const rateKey = body.sessionId || "default-workspace-session";
    const rateCheck = checkRateLimit(rateKey, body.maxRequestsPerMinute ?? 60);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Rate limit reached (${rateCheck.limit} requests/min). Retry in ${rateCheck.retryAfterSeconds}s.`,
          code: "RATE_LIMIT_EXCEEDED",
          hint: "You can adjust Requests Per Minute in Workspace Settings (Admin) or wait briefly.",
        },
        { status: 429 }
      );
    }

    const sanitizedMessages: ChatMessageInput[] = body.messages
      .filter(
        (m) =>
          m &&
          (m.role === "user" || m.role === "assistant" || m.role === "system") &&
          typeof m.content === "string" &&
          m.content.trim().length > 0
      )
      .slice(-20);

    if (sanitizedMessages.length === 0) {
      return NextResponse.json(
        { error: "Messages cannot be blank.", code: "EMPTY_MESSAGES" },
        { status: 400 }
      );
    }

    const totalPromptText = [
      body.systemPrompt ?? "",
      ...sanitizedMessages.map((m) => m.content),
    ].join("\n");
    const estimatedInput = estimateTokenCount(totalPromptText);

    if (estimatedInput > maxInputTokens) {
      return NextResponse.json(
        {
          error: `Prompt exceeds configured Max Input Token Budget (${estimatedInput} > ${maxInputTokens} tokens).`,
          code: "INPUT_TOKEN_LIMIT",
          hint: "Shorten your message, clear conversation history, or raise Max Input Token Budget in Settings.",
        },
        { status: 400 }
      );
    }

    const temperature = Math.min(Math.max(Number(body.temperature ?? 0.4), 0), 1);
    const sessionCreds = await readSessionCredentials();

    if (body.stream) {
      return createSseResponse(async (writer) => {
        const providerId = body.providerId!;
        const model = body.model!;
        let hasEmittedDelta = false;
        const emitDelta = (text: string) => {
          hasEmittedDelta = true;
          writer.send("delta", { text });
        };

        try {
          writer.send("status", {
            stage: "connecting",
            message: `Connecting to ${providerId}/${model}...`,
          });

          if (
            body.testQuotaFallback &&
            body.autoFallback &&
            providerId !== "demo"
          ) {
            throw new ProviderError(
              "Quota fallback drill (simulated HTTP 429) triggered to verify failover.",
              429,
              "QUOTA_EXCEEDED"
            );
          }

          const completion = await streamProviderChat(
            {
              providerId,
              model,
              messages: sanitizedMessages,
              systemPrompt: body.systemPrompt,
              maxOutputTokens,
              temperature,
              sessionCreds,
            },
            emitDelta
          );

          writer.send("done", {
            ...completion,
            rateLimit: {
              limit: rateCheck.limit,
              remaining: rateCheck.remaining,
            },
          });
        } catch (primaryErr) {
          const canFallback =
            !hasEmittedDelta &&
            body.autoFallback &&
            providerId !== "demo" &&
            primaryErr instanceof ProviderError &&
            (primaryErr.code === "QUOTA_EXCEEDED" ||
              primaryErr.code === "UPSTREAM_ERROR");

          if (!canFallback) {
            if (primaryErr instanceof ProviderError) {
              writer.send("error", {
                error: primaryErr.message,
                code: primaryErr.code,
                hint: primaryErr.hint,
              });
            } else {
              writer.send("error", {
                error:
                  primaryErr instanceof Error
                    ? primaryErr.message
                    : "Unexpected server error",
                code: "INTERNAL_ERROR",
              });
            }
            return;
          }

          let ollamaSkipReason =
            providerId === "ollama"
              ? "Already attempted Ollama as primary"
              : "Ollama endpoint not configured";
          const ollamaCred = resolveCredential("ollama", sessionCreds);
          if (providerId !== "ollama" && ollamaCred.value) {
            const targetOllama = body.ollamaModel || "qwen2.5:1.5b";
            writer.send("fallback", {
              from: `${providerId}/${model}`,
              to: `ollama/${targetOllama}`,
              reason: primaryErr.message,
            });
            writer.send("status", {
              stage: "fallback",
              message: `Failing over to local ollama/${targetOllama}...`,
            });
            try {
              const ollamaCompletion = await streamProviderChat(
                {
                  providerId: "ollama",
                  model: targetOllama,
                  messages: sanitizedMessages,
                  systemPrompt: body.systemPrompt,
                  maxOutputTokens,
                  temperature,
                  sessionCreds,
                },
                emitDelta
              );
              writer.send("done", {
                ...ollamaCompletion,
                fallbackUsed: {
                  from: `${providerId}/${model}`,
                  to: `ollama/${ollamaCompletion.model}`,
                  reason: primaryErr.message,
                },
                rateLimit: {
                  limit: rateCheck.limit,
                  remaining: rateCheck.remaining,
                },
              });
              return;
            } catch (ollamaErr) {
              ollamaSkipReason =
                ollamaErr instanceof Error
                  ? ollamaErr.message
                  : "Ollama unreachable";
            }
          }

          writer.send("fallback", {
            from: `${providerId}/${model}`,
            to: "demo/demo-assistant-v1",
            reason: `${primaryErr.message} · Local Ollama skipped: ${ollamaSkipReason}`,
          });
          writer.send("status", {
            stage: "fallback",
            message: "Failing over to Demo Mode (Simulated)...",
          });

          const demoCompletion = await streamProviderChat(
            {
              providerId: "demo",
              model: "demo-assistant-v1",
              messages: sanitizedMessages,
              systemPrompt: body.systemPrompt,
              maxOutputTokens,
              temperature,
              sessionCreds,
            },
            emitDelta
          );
          writer.send("done", {
            ...demoCompletion,
            fallbackUsed: {
              from: `${providerId}/${model}`,
              to: "demo/demo-assistant-v1",
              reason: `${primaryErr.message} · Local Ollama skipped: ${ollamaSkipReason}`,
            },
            rateLimit: {
              limit: rateCheck.limit,
              remaining: rateCheck.remaining,
            },
          });
        }
      });
    }

    try {
      if (
        body.testQuotaFallback &&
        body.autoFallback &&
        body.providerId !== "demo"
      ) {
        throw new ProviderError(
          "Quota fallback drill (simulated HTTP 429) triggered to verify failover.",
          429,
          "QUOTA_EXCEEDED"
        );
      }

      const completion = await runProviderChat({
        providerId: body.providerId,
        model: body.model,
        messages: sanitizedMessages,
        systemPrompt: body.systemPrompt,
        maxOutputTokens,
        temperature,
        sessionCreds,
      });

      return NextResponse.json({
        ...completion,
        rateLimit: {
          limit: rateCheck.limit,
          remaining: rateCheck.remaining,
        },
      });
    } catch (primaryErr) {
      const canFallback =
        body.autoFallback &&
        body.providerId !== "demo" &&
        primaryErr instanceof ProviderError &&
        (primaryErr.code === "QUOTA_EXCEEDED" ||
          primaryErr.code === "UPSTREAM_ERROR");

      if (!canFallback) {
        throw primaryErr;
      }

      let ollamaSkipReason =
        body.providerId === "ollama"
          ? "Already attempted Ollama as primary"
          : "Ollama endpoint not configured";
      const ollamaCred = resolveCredential("ollama", sessionCreds);
      if (body.providerId !== "ollama" && ollamaCred.value) {
        try {
          const ollamaCompletion = await runProviderChat({
            providerId: "ollama",
            model: body.ollamaModel || "qwen2.5:1.5b",
            messages: sanitizedMessages,
            systemPrompt: body.systemPrompt,
            maxOutputTokens,
            temperature,
            sessionCreds,
          });
          return NextResponse.json({
            ...ollamaCompletion,
            fallbackUsed: {
              from: `${body.providerId}/${body.model}`,
              to: `ollama/${ollamaCompletion.model}`,
              reason: primaryErr.message,
            },
            rateLimit: {
              limit: rateCheck.limit,
              remaining: rateCheck.remaining,
            },
          });
        } catch (ollamaErr) {
          ollamaSkipReason =
            ollamaErr instanceof Error
              ? ollamaErr.message
              : "Ollama unreachable";
        }
      }

      const demoCompletion = await runProviderChat({
        providerId: "demo",
        model: "demo-assistant-v1",
        messages: sanitizedMessages,
        systemPrompt: body.systemPrompt,
        maxOutputTokens,
        temperature,
        sessionCreds,
      });

      return NextResponse.json({
        ...demoCompletion,
        fallbackUsed: {
          from: `${body.providerId}/${body.model}`,
          to: "demo/demo-assistant-v1",
          reason: `${primaryErr.message} · Local Ollama skipped: ${ollamaSkipReason}`,
        },
        rateLimit: {
          limit: rateCheck.limit,
          remaining: rateCheck.remaining,
        },
      });
    }
  } catch (error) {
    if (error instanceof ProviderError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          hint: error.hint,
        },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Unexpected server error";
    return NextResponse.json(
      { error: message, code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
