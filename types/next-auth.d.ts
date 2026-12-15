import type { DefaultSession } from "next-auth";
import type { Role } from "@/lib/auth/roles";

declare module "next-auth" {
  interface User {
    role?: Role;
    sessionId?: string;
  }

  interface Session {
    /** Server-side session row id (lib/auth/sessions.ts). */
    sessionId: string;
    user: DefaultSession["user"] & {
      id: string;
      email: string;
      role: Role;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: Role;
    /** Server-side session row id. */
    sid?: string;
    /** When the user signed in (seconds). Enforces the absolute session lifetime. */
    authTime?: number;
    /** Last time the token was checked against the database (seconds). */
    checkedAt?: number;
  }
}
