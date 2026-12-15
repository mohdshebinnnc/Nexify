/**
 * Session token lifecycle.
 *
 * The session cookie holds an Auth.js JWT, encrypted (JWE, A256CBC-HS512)
 * with AUTH_SECRET, in an HttpOnly, SameSite=Lax cookie (Secure over HTTPS),
 * so page scripts cannot read it and other sites cannot ride on it. The token
 * points at a server-side session row (`sid`, see lib/auth/sessions.ts).
 *
 * - Idle timeout: SESSION_MAX_AGE_SECONDS. Each visit re-issues the cookie, so
 *   active users stay signed in.
 * - Absolute lifetime: SESSION_ABSOLUTE_MAX_AGE_SECONDS after sign-in, checked
 *   here and by the session row's expiresAt.
 * - Revalidation: at most every SESSION_REVALIDATE_SECONDS the token is checked
 *   against its session row. A revoked or expired session, or a deleted
 *   account, ends it; role and name changes are picked up. Protected API
 *   routes do not wait for this: they check the session row on every request
 *   (lib/auth/guards.ts).
 */
import type { JWT } from "next-auth/jwt";
import type { AuthenticatedUser } from "@/lib/auth/credentials";
import { isRole } from "@/lib/auth/roles";
import { SESSION_ABSOLUTE_MAX_AGE_SECONDS, type ActiveSession } from "@/lib/auth/sessions";
import { isUserId } from "@/lib/auth/validation";

export { SESSION_ABSOLUTE_MAX_AGE_SECONDS };
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_REVALIDATE_SECONDS = 60;
const REVALIDATE_TIMEOUT_MS = 3_000;

export type LoadSession = (sessionId: string) => Promise<ActiveSession | null>;

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Claims written when the user signs in. Nothing secret goes in the token. */
export function tokenForUser(user: AuthenticatedUser, now = nowSeconds()): JWT {
  return {
    sub: user.id,
    sid: user.sessionId,
    email: user.email,
    name: user.name,
    role: user.role,
    authTime: now,
    checkedAt: now,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Decide whether an existing token is still valid. Returns the (possibly
 * refreshed) token, or null to end the session; Auth.js then deletes the cookie.
 */
export async function refreshSessionToken(
  token: JWT,
  load: LoadSession,
  { force = false, now = nowSeconds() }: { force?: boolean; now?: number } = {}
): Promise<JWT | null> {
  // Tokens from the old guest/Google sign-in lack these claims: end them.
  if (!isUserId(token.sub) || !isUserId(token.sid) || typeof token.authTime !== "number") return null;
  if (now - token.authTime > SESSION_ABSOLUTE_MAX_AGE_SECONDS) return null;

  const fresh = typeof token.checkedAt === "number" && now - token.checkedAt < SESSION_REVALIDATE_SECONDS;
  if (fresh && !force) return token;

  let session: ActiveSession | null;
  try {
    session = await withTimeout(load(token.sid), REVALIDATE_TIMEOUT_MS);
  } catch (error) {
    // A database hiccup should not sign everyone out. The token stays valid
    // and is re-checked on the next request; protected API routes check the
    // session row themselves, so they still fail closed.
    console.error("[auth] session revalidation failed:", error);
    return token;
  }

  if (!session || session.user.id !== token.sub || !isRole(session.user.role)) return null;
  const { email, name, role } = session.user;
  return { ...token, email, name, role, checkedAt: now };
}
