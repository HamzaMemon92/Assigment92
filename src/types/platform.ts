export type KnownProviderId =
  | "gemini"
  | "cerebras"
  | "openrouter"
  | "mistral"
  | "ollama"
  | "demo"
  | "openai"
  | "anthropic"
  | "azure-openai";

export type ProviderId = KnownProviderId | (string & {});

export type ProviderStatus =
  | "ready"
  | "unconfigured"
  | "simulated"
  | "disabled"
  | "error";

export interface LLMProvider {
  id: ProviderId;
  name: string;
  description: string;
  kind: "live" | "simulated";
  enabled: boolean;
  status: ProviderStatus;
  models: string[];
  defaultModel: string;
  envVarHint?: string;
}

export interface PlatformTool {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: "math" | "business" | "developer" | "utility";
  enabled: boolean;
  isBuiltIn: boolean;
  config: Record<string, string | number | boolean>;
  sampleInput: string;
  inputSchemaHint?: string;
}

export interface MCPToolSummary {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface MCPServerConfig {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  transport: "streamable-http" | "sse";
  authType: "server-env" | "none";
  isGenuineGitHub: boolean;
  status: "connected" | "disconnected" | "error";
  lastCheckedAt?: string;
  lastError?: string;
  serverInfo?: {
    name?: string;
    version?: string;
  };
  discoveredTools: MCPToolSummary[];
}

export interface AIAgent {
  id: string;
  name: string;
  description: string;
  instructions: string;
  providerId: ProviderId;
  model: string;
  assignedToolIds: string[];
  assignedMcpTools: string[];
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationItem {
  id: string;
  name: string;
  description: string;
  category: string;
  status: "connected" | "disconnected";
  isSimulated: boolean;
  note?: string;
  workspaceLabel?: string;
}

export interface ServerConnection {
  id: string;
  name: string;
  endpoint: string;
  connectionType: "REST API" | "Webhook" | "Inference Tunnel" | "gRPC";
  authMethod: string;
  status: "connected" | "disconnected" | "error";
  isSimulated: boolean;
  lastCheckedAt?: string;
}

export interface UserSession {
  signedIn: boolean;
  userId: string;
  name: string;
  email: string;
  workspaceName: string;
  workspaceId: string;
}

export interface SecuritySettings {
  activeRole: "Platform Admin" | "AI Developer" | "Viewer";
  enforceRateLimit: boolean;
  maxRequestsPerMinute: number;
  maxTokensPerRequest: number;
  defaultMaxInputTokens: number;
  defaultMaxOutputTokens: number;
  strictEndpointValidation: boolean;
  redactSensitiveLogs: boolean;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  type: "playground" | "agent" | "tool" | "mcp" | "system";
  title: string;
  detail: string;
  inputPreview?: string;
  outputPreview?: string;
  href?: string;
  provider?: string;
  model?: string;
  status: "success" | "error" | "simulated";
  tokensUsed?: number;
  latencyMs?: number;
  isSimulated: boolean;
}

export interface PlatformState {
  version: number;
  session: UserSession;
  providers: LLMProvider[];
  tools: PlatformTool[];
  mcpServers: MCPServerConfig[];
  agents: AIAgent[];
  integrations: IntegrationItem[];
  serverConnections: ServerConnection[];
  security: SecuritySettings;
  activities: ActivityEvent[];
}
