import { cookies } from "next/headers";
import type { WorkspaceRole } from "@/lib/auth-accounts";

export type CredentialProviderId =
  | "gemini"
  | "cerebras"
  | "openrouter"
  | "mistral"
  | "openai"
  | "ollama"
  | "github_mcp";

export type SessionCredentialsMap = Partial<Record<CredentialProviderId, string>>;

export interface SessionRoleCookie {
  email: string;
  role: WorkspaceRole;
}

export const SESSION_CRED_COOKIE = "aether_session_creds";
export const SESSION_ROLE_COOKIE = "aether_session_role";

const VALID_ROLES = new Set<WorkspaceRole>([
  "Platform Admin",
  "AI Developer",
  "Viewer",
]);

export async function readSessionRole(): Promise<SessionRoleCookie | null> {
  try {
    const store = await cookies();
    const raw = store.get(SESSION_ROLE_COOKIE)?.value;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionRoleCookie>;
    if (
      typeof parsed?.email === "string" &&
      typeof parsed?.role === "string" &&
      VALID_ROLES.has(parsed.role as WorkspaceRole)
    ) {
      return {
        email: parsed.email.trim().toLowerCase(),
        role: parsed.role as WorkspaceRole,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function readSessionCredentials(): Promise<SessionCredentialsMap> {
  try {
    const store = await cookies();
    const raw = store.get(SESSION_CRED_COOKIE)?.value;
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};

    const clean: SessionCredentialsMap = {};
    const record = parsed as Record<string, unknown>;
    for (const key of [
      "gemini",
      "cerebras",
      "openrouter",
      "mistral",
      "openai",
      "ollama",
      "github_mcp",
    ] as const) {
      const val = record[key];
      if (typeof val === "string" && val.trim().length > 0) {
        clean[key] = val.trim();
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function resolveCredential(
  providerId: CredentialProviderId,
  sessionCreds: SessionCredentialsMap
): { value: string | null; source: "session" | "env" | null } {
  const sessionVal = sessionCreds[providerId]?.trim();
  if (sessionVal) {
    return { value: sessionVal, source: "session" };
  }

  const envMap: Record<CredentialProviderId, string | undefined> = {
    gemini: process.env.GEMINI_API_KEY,
    cerebras: process.env.CEREBRAS_API_KEY,
    openrouter: process.env.OPENROUTER_API_KEY,
    mistral: process.env.MISTRAL_API_KEY,
    openai: process.env.OPENAI_API_KEY,
    ollama: process.env.OLLAMA_BASE_URL,
    github_mcp: process.env.GITHUB_MCP_TOKEN || process.env.GITHUB_TOKEN,
  };

  const envVal = envMap[providerId]?.trim();
  if (envVal) {
    return { value: envVal, source: "env" };
  }

  return { value: null, source: null };
}
