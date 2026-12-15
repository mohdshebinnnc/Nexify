/**
 * Server-side access checks for route handlers and server components.
 *
 * - getSessionUser(): who the session cookie says this is. Cheap (no database
 *   query); used where the answer only labels data, e.g. saving history.
 * - getCurrentUser(): the same, confirmed against the server-side session row
 *   and the account, so sign-out elsewhere, revoked sessions, deleted accounts
 *   and role changes take effect on the very next request.
 * - requireUser(permission): getCurrentUser() plus the permission table.
 *   Throws ApiError 401 (no valid session) or 403 (role not allowed).
 */
import { auth } from "@/lib/auth";
import { can, isRole, type Permission, type Role } from "@/lib/auth/roles";
import { findActiveSession } from "@/lib/auth/sessions";
import { isUserId } from "@/lib/auth/validation";
import { ApiError } from "@/lib/http";

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  sessionId: string;
}

export const UNAUTHENTICATED = "UNAUTHENTICATED";
export const FORBIDDEN = "FORBIDDEN";

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await auth();
  const user = session?.user;
  if (!user || !isUserId(user.id) || !isRole(user.role) || !isUserId(session.sessionId)) return null;
  return { id: user.id, email: user.email, name: user.name ?? null, role: user.role, sessionId: session.sessionId };
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const claimed = await getSessionUser();
  if (!claimed) return null;
  const active = await findActiveSession(claimed.sessionId);
  if (!active || active.user.id !== claimed.id) return null;
  return { ...active.user, sessionId: active.sessionId };
}

export async function requireUser(permission?: Permission): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new ApiError("Your session has expired or you are not signed in. Please sign in to continue.", 401, UNAUTHENTICATED);
  }
  if (permission && !can(user.role, permission)) {
    throw new ApiError("You don't have permission to do that.", 403, FORBIDDEN);
  }
  return user;
}
