import { NextResponse } from "next/server";
import { runAgentTurn, type AgentRunRequest } from "@/lib/agent-runner";
import { ProviderError } from "@/lib/llm-providers";
import { readSessionCredentials } from "@/lib/session-credentials";
import { createSseResponse } from "@/lib/sse";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<AgentRunRequest> & {
      stream?: boolean;
    };

    if (!body?.agent?.id || !body?.agent?.name) {
      return NextResponse.json(
        { error: "Agent configuration is required.", code: "INVALID_AGENT" },
        { status: 400 }
      );
    }

    const sessionCreds = await readSessionCredentials();
    const runReq: AgentRunRequest = {
      agent: body.agent,
      messages: Array.isArray(body.messages) ? body.messages : [],
      assignedTools: Array.isArray(body.assignedTools)
        ? body.assignedTools
        : [],
      mcpServer: body.mcpServer,
      assignedMcpTools: Array.isArray(body.assignedMcpTools)
        ? body.assignedMcpTools
        : [],
      maxInputTokens: body.maxInputTokens,
      maxOutputTokens: body.maxOutputTokens,
      maxRequestsPerMinute: body.maxRequestsPerMinute,
      sessionId: body.sessionId,
      autoFallback: body.autoFallback,
      ollamaModel: body.ollamaModel,
      sessionCreds,
    };

    if (body.stream) {
      return createSseResponse(async (writer) => {
        try {
          writer.send("status", {
            stage: "connecting",
            message: `Starting ${runReq.agent.name} (${runReq.agent.providerId}/${runReq.agent.model})...`,
          });

          const result = await runAgentTurn(runReq, {
            onStatus: (stage, message) =>
              writer.send("status", { stage, message }),
            onPlan: (calls) => writer.send("plan", { calls }),
            onToolStart: (stepIndex, kind, toolName) =>
              writer.send("tool_start", { stepIndex, kind, toolName }),
            onToolDone: (traceStep) => writer.send("tool_done", traceStep),
            onFallback: (info) => writer.send("fallback", info),
            onDelta: (text) => writer.send("delta", { text }),
          });

          writer.send("done", result);
        } catch (err) {
          if (err instanceof ProviderError) {
            writer.send("error", {
              error: err.message,
              code: err.code,
              hint: err.hint,
            });
            return;
          }
          const message =
            err instanceof Error ? err.message : "Failed to run agent.";
          writer.send("error", { error: message, code: "AGENT_RUN_ERROR" });
        }
      });
    }

    const result = await runAgentTurn(runReq);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ProviderError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          hint: err.hint,
        },
        { status: err.status }
      );
    }
    const message =
      err instanceof Error ? err.message : "Failed to run agent.";
    return NextResponse.json(
      { error: message, code: "AGENT_RUN_ERROR" },
      { status: 500 }
    );
  }
}
