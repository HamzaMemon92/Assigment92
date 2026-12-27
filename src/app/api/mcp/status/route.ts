import { NextResponse } from "next/server";
import {
  readSessionCredentials,
  resolveCredential,
} from "@/lib/session-credentials";

export async function GET() {
  const sessionCreds = await readSessionCredentials();
  const resolved = resolveCredential("github_mcp", sessionCreds);
  return NextResponse.json({
    githubTokenConfigured: Boolean(resolved.value),
    source: resolved.source,
  });
}
