import { NextResponse } from "next/server";
import type { WorkspaceRole } from "@/lib/auth-accounts";
import { SESSION_ROLE_COOKIE } from "@/lib/session-credentials";

interface WorkspaceUserRecord {
  userId: string;
  name: string;
  email: string;
  password: string;
  role: WorkspaceRole;
}

function getWorkspaceAccounts(): WorkspaceUserRecord[] {
  return [
    {
      userId: "usr_hamza_01",
      name: "Hamza Memon",
      email: "hamza@aether.ai",
      password: process.env.DEMO_ADMIN_PASSWORD || "Admin@123",
      role: "Platform Admin",
    },
    {
      userId: "usr_dev_02",
      name: "Aarav Shah",
      email: "dev@aether.ai",
      password: process.env.DEMO_DEV_PASSWORD || "Dev@123",
      role: "AI Developer",
    },
    {
      userId: "usr_viewer_03",
      name: "Guest Reviewer",
      email: "viewer@aether.ai",
      password: process.env.DEMO_VIEWER_PASSWORD || "Viewer@123",
      role: "Viewer",
    },
  ];
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      email?: unknown;
      password?: unknown;
    };

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { ok: false, error: "Work email and password are required." },
        { status: 400 }
      );
    }

    const matched = getWorkspaceAccounts().find(
      (acc) => acc.email.toLowerCase() === email && acc.password === password
    );

    if (!matched) {
      return NextResponse.json(
        { ok: false, error: "Invalid work email or password." },
        { status: 401 }
      );
    }

    const response = NextResponse.json({
      ok: true,
      user: {
        userId: matched.userId,
        name: matched.name,
        email: matched.email,
        role: matched.role,
      },
    });
    response.cookies.set(
      SESSION_ROLE_COOKIE,
      JSON.stringify({ email: matched.email, role: matched.role }),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24,
      }
    );
    return response;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Unable to process sign-in request." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true, signedOut: true });
  response.cookies.delete(SESSION_ROLE_COOKIE);
  return response;
}
