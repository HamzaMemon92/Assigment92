"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Edit3,
  Plus,
  Server,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { usePlatform } from "@/context/platform-context";
import { getRoleCapabilities } from "@/lib/auth-accounts";
import type { ServerConnection } from "@/types/platform";

let srvSeq = 0;
function createServerId(): string {
  srvSeq += 1;
  return `srv-${Date.now().toString(36)}-${srvSeq}`;
}

export default function ServerConnectionsPage() {
  const { state, setState, addActivity } = usePlatform();
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testMessages, setTestMessages] = useState<Record<string, string>>({});

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [connectionType, setConnectionType] =
    useState<ServerConnection["connectionType"]>("REST API");
  const [authMethod, setAuthMethod] = useState("Bearer Token (Managed)");

  const connectedCount = state.serverConnections.filter(
    (s) => s.status === "connected"
  ).length;
  const canManageServers = getRoleCapabilities(
    state.security.activeRole
  ).canManageInfrastructure;

  const openCreateModal = () => {
    setEditingId(null);
    setName("");
    setEndpoint("");
    setConnectionType("REST API");
    setAuthMethod("Bearer Token (Managed)");
    setModalOpen(true);
  };

  const openEditModal = (srv: ServerConnection) => {
    setEditingId(srv.id);
    setName(srv.name);
    setEndpoint(srv.endpoint);
    setConnectionType(srv.connectionType);
    setAuthMethod(srv.authMethod);
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEndpoint = endpoint.trim();
    if (!cleanName || !cleanEndpoint) return;

    if (editingId) {
      setState((prev) => ({
        ...prev,
        serverConnections: prev.serverConnections.map((s) =>
          s.id === editingId
            ? {
                ...s,
                name: cleanName,
                endpoint: cleanEndpoint,
                connectionType,
                authMethod: authMethod.trim() || "None",
              }
            : s
        ),
      }));
    } else {
      const created: ServerConnection = {
        id: createServerId(),
        name: cleanName,
        endpoint: cleanEndpoint,
        connectionType,
        authMethod: authMethod.trim() || "Bearer Token",
        status: "disconnected",
        isSimulated: true,
      };
      setState((prev) => ({
        ...prev,
        serverConnections: [created, ...prev.serverConnections],
      }));
    }
    setModalOpen(false);
  };

  const handleDelete = (id: string) => {
    setState((prev) => ({
      ...prev,
      serverConnections: prev.serverConnections.filter((s) => s.id !== id),
    }));
  };

  const handleTestConnection = (srv: ServerConnection) => {
    setTestingId(srv.id);
    setTimeout(() => {
      const isHttps = srv.endpoint.startsWith("https://");
      const nextStatus: ServerConnection["status"] = isHttps
        ? "connected"
        : "error";
      const latency = 42;
      const msg = isHttps
        ? `Simulated handshake succeeded (${latency}ms).`
        : "Simulated check flagged non-HTTPS endpoint.";

      setState((prev) => ({
        ...prev,
        serverConnections: prev.serverConnections.map((s) =>
          s.id === srv.id
            ? {
                ...s,
                status: nextStatus,
                lastCheckedAt: new Date().toISOString(),
              }
            : s
        ),
      }));
      setTestMessages((prev) => ({ ...prev, [srv.id]: msg }));
      setTestingId(null);

      addActivity({
        type: "system",
        title: `Server test: ${srv.name}`,
        detail: msg,
        status: "simulated",
        latencyMs: latency,
        isSimulated: true,
      });
    }, 350);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Server Connections"
        description="Manage external REST, Webhook, gRPC, and tunnel endpoints connected to your workspace."
        badge={
          <Badge variant="simulated" dot>
            {connectedCount} / {state.serverConnections.length} Connected
            (Simulated)
          </Badge>
        }
        actions={
          <>
            <Link href="/mcp-servers">
              <Button variant="secondary" size="sm">
                <Boxes className="h-3.5 w-3.5 text-indigo-500" />
                Live GitHub MCP
              </Button>
            </Link>
            {canManageServers ? (
              <Button variant="primary" size="sm" onClick={openCreateModal}>
                <Plus className="h-3.5 w-3.5" />
                Add Connection
              </Button>
            ) : (
              <Badge variant="neutral">
                Read-Only ({state.security.activeRole})
              </Badge>
            )}
          </>
        }
      />

      {state.serverConnections.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={Server}
              title="No external server connections"
              description="Add a REST API, Webhook, Inference Tunnel, or gRPC connection configuration."
              action={
                canManageServers ? (
                  <Button variant="primary" size="sm" onClick={openCreateModal}>
                    <Plus className="h-3.5 w-3.5" />
                    Add Connection
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          {state.serverConnections.map((srv) => (
            <Card
              key={srv.id}
              className="flex min-w-0 flex-col justify-between overflow-hidden"
            >
              <CardHeader className="flex-wrap gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-indigo-500">
                    <Server className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="truncate">{srv.name}</CardTitle>
                      <Badge variant="simulated">Simulated</Badge>
                    </div>
                    <CardDescription className="truncate font-mono text-[11px]">
                      {srv.endpoint}
                    </CardDescription>
                  </div>
                </div>
                <Badge
                  dot
                  variant={
                    srv.status === "connected"
                      ? "success"
                      : srv.status === "error"
                        ? "error"
                        : "neutral"
                  }
                >
                  {srv.status === "connected"
                    ? "Connected"
                    : srv.status === "error"
                      ? "Error"
                      : "Disconnected"}
                </Badge>
              </CardHeader>

              <CardContent className="min-w-0 space-y-4 text-xs">
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Type
                    </span>
                    <span className="mt-0.5 block truncate font-medium text-[var(--text-primary)]">
                      {srv.connectionType}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Auth Method
                    </span>
                    <span className="mt-0.5 block truncate font-medium text-[var(--text-primary)]">
                      {srv.authMethod}
                    </span>
                  </div>
                </div>

                {testMessages[srv.id] && (
                  <div
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                      srv.status === "error"
                        ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                        : "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    {srv.status === "error" ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span className="min-w-0 break-words">
                      {testMessages[srv.id]}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-muted)] pt-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!canManageServers}
                    loading={testingId === srv.id}
                    onClick={() => handleTestConnection(srv)}
                  >
                    <Activity className="h-3.5 w-3.5" />
                    Test Connection
                  </Button>
                  {canManageServers && (
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditModal(srv)}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(srv.id)}
                        aria-label={`Delete ${srv.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <Card className="max-h-[90vh] w-full max-w-md overflow-y-auto shadow-2xl">
            <CardHeader>
              <div>
                <CardTitle>
                  {editingId ? "Edit Server Connection" : "Add Server Connection"}
                </CardTitle>
                <CardDescription>
                  Simulated endpoint definition stored in workspace config
                </CardDescription>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                aria-label="Close server connection modal"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSave} className="space-y-4">
                <div>
                  <label
                    htmlFor="srv-name"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Server Name
                  </label>
                  <input
                    id="srv-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. CRM Customer API"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="srv-endpoint"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Endpoint URL
                  </label>
                  <input
                    id="srv-endpoint"
                    type="url"
                    required
                    value={endpoint}
                    onChange={(e) => setEndpoint(e.target.value)}
                    placeholder="https://api.example.com/v1"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="srv-type"
                      className="block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Connection Type
                    </label>
                    <select
                      id="srv-type"
                      value={connectionType}
                      onChange={(e) =>
                        setConnectionType(
                          e.target.value as ServerConnection["connectionType"]
                        )
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="REST API">REST API</option>
                      <option value="Webhook">Webhook</option>
                      <option value="Inference Tunnel">Inference Tunnel</option>
                      <option value="gRPC">gRPC</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="srv-auth"
                      className="block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Auth Scheme
                    </label>
                    <input
                      id="srv-auth"
                      type="text"
                      value={authMethod}
                      onChange={(e) => setAuthMethod(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Save Connection
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
