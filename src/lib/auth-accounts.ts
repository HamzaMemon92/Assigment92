import type { SecuritySettings } from "@/types/platform";

export type WorkspaceRole = SecuritySettings["activeRole"];

export const ADMIN_ACCOUNT_EMAIL = "hamza@aether.ai";

export function isAdminAccountEmail(email: string | undefined): boolean {
  return (email ?? "").trim().toLowerCase() === ADMIN_ACCOUNT_EMAIL;
}

export interface RoleCapabilities {
  canManageInfrastructure: boolean;
  canBuildAgentsAndTools: boolean;
  canRunTests: boolean;
}

export function getRoleCapabilities(role: WorkspaceRole): RoleCapabilities {
  if (role === "Platform Admin") {
    return {
      canManageInfrastructure: true,
      canBuildAgentsAndTools: true,
      canRunTests: true,
    };
  }
  if (role === "AI Developer") {
    return {
      canManageInfrastructure: false,
      canBuildAgentsAndTools: true,
      canRunTests: true,
    };
  }
  return {
    canManageInfrastructure: false,
    canBuildAgentsAndTools: false,
    canRunTests: true,
  };
}
