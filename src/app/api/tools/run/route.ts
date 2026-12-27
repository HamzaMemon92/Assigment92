import { NextResponse } from "next/server";
import { executePlatformTool, type ToolConfigMap } from "@/lib/tools-engine";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      slug?: string;
      input?: Record<string, unknown>;
      config?: ToolConfigMap;
    };

    if (!body?.slug || typeof body.slug !== "string") {
      return NextResponse.json(
        { ok: false, error: "Tool slug is required." },
        { status: 400 }
      );
    }

    const inputObj =
      body.input && typeof body.input === "object" && !Array.isArray(body.input)
        ? body.input
        : {};

    const result = await executePlatformTool(
      body.slug,
      inputObj,
      body.config ?? {}
    );
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload in tool execution request." },
      { status: 400 }
    );
  }
}
