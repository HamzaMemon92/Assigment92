import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { PlatformProvider } from "@/context/platform-context";
import { ThemeProvider } from "@/context/theme-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aether AI — Centralized AI Platform Demo",
  description:
    "Unified AI control plane for model providers, dynamic agents, tools, and live MCP server integration.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full font-sans">
        <ThemeProvider>
          <PlatformProvider>
            <AppShell>{children}</AppShell>
          </PlatformProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
