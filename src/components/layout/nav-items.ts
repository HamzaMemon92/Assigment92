import {
  Activity,
  Bot,
  Boxes,
  Cpu,
  LayoutDashboard,
  MessageSquare,
  Plug,
  Server,
  ShieldCheck,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  group: "Core" | "Capabilities" | "Infrastructure";
  highlightMcp?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    href: "/",
    icon: LayoutDashboard,
    group: "Core",
  },
  {
    label: "Playground",
    href: "/playground",
    icon: MessageSquare,
    group: "Core",
  },
  {
    label: "Models / Providers",
    href: "/providers",
    icon: Cpu,
    group: "Core",
  },
  {
    label: "Agents",
    href: "/agents",
    icon: Bot,
    group: "Capabilities",
  },
  {
    label: "MCP Servers",
    href: "/mcp-servers",
    icon: Boxes,
    group: "Capabilities",
    highlightMcp: true,
  },
  {
    label: "Tools",
    href: "/tools",
    icon: Wrench,
    group: "Capabilities",
  },
  {
    label: "Integrations",
    href: "/integrations",
    icon: Plug,
    group: "Infrastructure",
  },
  {
    label: "Server Connections",
    href: "/server-connections",
    icon: Server,
    group: "Infrastructure",
  },
  {
    label: "Access & Security",
    href: "/security",
    icon: ShieldCheck,
    group: "Infrastructure",
  },
  {
    label: "Monitoring",
    href: "/monitoring",
    icon: Activity,
    group: "Infrastructure",
  },
];

export const NAV_GROUPS: Array<NavItem["group"]> = [
  "Core",
  "Capabilities",
  "Infrastructure",
];
