/**
 * Email + password verification for the Auth.js Credentials provider.
 *
 * Defences, in order:
 * 1. Per-IP and per-email throttles (in-memory) slow down password spraying
 *    and targeted guessing on a single server instance.
 * 2. A per-account lockout stored in the database (works across instances):
 *    MAX_FAILED_LOGINS failures within LOCKOUT_WINDOW_MS lock the account for
 *    LOCKOUT_MS. The lock expires on its own, so an attacker can delay but not
 *    permanently block the real owner.
 * 3. Unknown emails and wrong passwords get the same answer and take the same
 *    time (a dummy Argon2 check), so sign-in does not reveal who has an account.
 */
import { CredentialsSignin } from "@auth/core/errors";
import { LOCKOUT_MINUTES } from "@/lib/auth/messages";
import { burnPasswordCheck, hashPassword, needsRehash, verifyPassword } from "@/lib/auth/password";
import type { Role } from "@/lib/auth/roles";
import { createSession } from "@/lib/auth/sessions";
import { parseCredentials } from "@/lib/auth/validation";
import { getClientIp } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_WINDOW_MS = 15 * 60_000;
export const LOCKOUT_MS = LOCKOUT_MINUTES * 60_000;
const IP_LIMIT = { limit: 30, windowMs: 15 * 60_000 };
const EMAIL_LIMIT = { limit: 10, windowMs: 15 * 60_000 };

/** Reasons a sign-in can fail. Sent to the browser as ?code=..., so they must stay generic. */
export type SignInFailure = "invalid_credentials" | "locked" | "rate_limited" | "unavailable";

export class PasswordSignInError extends CredentialsSignin {
  constructor(failure: SignInFailure) {
    super(failure);
    this.code = failure;
  }
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  /** The server-side session opened by this sign-in (lib/auth/sessions.ts). */
  sessionId: string;
}

const userSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  passwordHash: true,
  failedLoginAttempts: true,
  lastFailedLoginAt: true,
  lockedUntil: true,
} as const;

async function recordFailure(
  user: { id: string; lastFailedLoginAt: Date | null },
  now: number
): Promise<"locked" | "counted"> {
  const inWindow = user.lastFailedLoginAt !== null && now - user.lastFailedLoginAt.getTime() < LOCKOUT_WINDOW_MS;
  // Atomic increment, so parallel guesses cannot slip past the limit.
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginAttempts: inWindow ? { increment: 1 } : 1,
      lastFailedLoginAt: new Date(now),
    },
    select: { failedLoginAttempts: true },
  });
  if (updated.failedLoginAttempts < MAX_FAILED_LOGINS) return "counted";
  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: new Date(now + LOCKOUT_MS) },
  });
  console.warn(`[auth] account ${user.id} locked after ${MAX_FAILED_LOGINS} failed sign-ins`);
  return "locked";
}

/**
 * Check submitted credentials. On success, opens a server-side session and
 * returns the user; otherwise throws PasswordSignInError, which Auth.js turns
 * into ?error=CredentialsSignin&code=...
 */
export async function authenticateWithPassword(
  input: unknown,
  request?: Request,
  now: number = Date.now()
): Promise<AuthenticatedUser> {
  const ip = request ? getClientIp(request) : "unknown";
  if (!rateLimit(`login:ip:${ip}`, { ...IP_LIMIT, now }).ok) throw new PasswordSignInError("rate_limited");

  const credentials = parseCredentials(input);
  if (!credentials) throw new PasswordSignInError("invalid_credentials");
  if (!rateLimit(`login:email:${credentials.email}`, { ...EMAIL_LIMIT, now }).ok) {
    throw new PasswordSignInError("rate_limited");
  }

  try {
    const user = await prisma.user.findUnique({ where: { email: credentials.email }, select: userSelect });
    if (!user) {
      await burnPasswordCheck(credentials.password);
      throw new PasswordSignInError("invalid_credentials");
    }

    // While locked, do not even check the password: guesses must not make progress.
    if (user.lockedUntil && user.lockedUntil.getTime() > now) throw new PasswordSignInError("locked");

    if (!(await verifyPassword(user.passwordHash, credentials.password))) {
      const outcome = await recordFailure(user, now);
      throw new PasswordSignInError(outcome === "locked" ? "locked" : "invalid_credentials");
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lastFailedLoginAt: null,
        lockedUntil: null,
        lastLoginAt: new Date(now),
        // Transparently upgrade hashes made with older, weaker parameters.
        ...(needsRehash(user.passwordHash) && { passwordHash: await hashPassword(credentials.password) }),
      },
    });

    const sessionId = await createSession(user.id, request?.headers.get("user-agent") ?? null, now);
    return { id: user.id, email: user.email, name: user.name, role: user.role, sessionId };
  } catch (error) {
    if (error instanceof PasswordSignInError) throw error;
    // Database down or similar: say so, rather than "wrong password".
    console.error("[auth] sign-in check failed:", error);
    throw new PasswordSignInError("unavailable");
  }
}
