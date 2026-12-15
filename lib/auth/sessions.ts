/**
 * Server-side session registry (server only).
 *
 * Every sign-in creates a row in `sessions`, and the session cookie carries
 * its id. The cookie alone is not enough: a session is valid only while its
 * row exists, is not revoked and has not passed its absolute expiry. That is
 * what makes sign-out, "sign out of other devices" and password changes take
 * effect on the server, instead of merely deleting a cookie in one browser.
 */
import type { Role } from "@/lib/auth/roles";
import { prisma } from "@/lib/prisma";

/** Absolute session lifetime. The idle timeout is the cookie's maxAge (lib/auth/token.ts). */
export const SESSION_ABSOLUTE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
/** Oldest sessions beyond this many per user are revoked at sign-in. */
export const MAX_SESSIONS_PER_USER = 10;
/** Revoked or expired rows are deleted this long after they stop being valid. */
const RETAIN_DEAD_SESSIONS_MS = 7 * 24 * 60 * 60 * 1000;

export interface ActiveSession {
  sessionId: string;
  user: { id: string; email: string; name: string | null; role: Role };
}

const sessionUserSelect = {
  revokedAt: true,
  expiresAt: true,
  user: { select: { id: true, email: true, name: true, role: true } },
} as const;

/** Start a session for a user who just proved their password. */
export async function createSession(userId: string, userAgent: string | null, now = Date.now()): Promise<string> {
  // Housekeeping for this user only: drop long-dead rows, cap live ones.
  await prisma.session.deleteMany({
    where: {
      userId,
      OR: [
        { expiresAt: { lt: new Date(now - RETAIN_DEAD_SESSIONS_MS) } },
        { revokedAt: { lt: new Date(now - RETAIN_DEAD_SESSIONS_MS) } },
      ],
    },
  });
  const live = await prisma.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date(now) } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true },
  });
  const excess = live.slice(MAX_SESSIONS_PER_USER - 1).map((s) => s.id);
  if (excess.length) {
    await prisma.session.updateMany({ where: { id: { in: excess } }, data: { revokedAt: new Date(now) } });
  }

  const session = await prisma.session.create({
    data: {
      userId,
      userAgent: userAgent?.slice(0, 255) || null,
      createdAt: new Date(now),
      lastSeenAt: new Date(now),
      expiresAt: new Date(now + SESSION_ABSOLUTE_MAX_AGE_SECONDS * 1000),
    },
    select: { id: true },
  });
  return session.id;
}

/**
 * The session's user if the session is still valid, otherwise null.
 * `touch` records activity (used by the periodic token re-check).
 */
export async function findActiveSession(
  sessionId: string,
  { touch = false, now = Date.now() }: { touch?: boolean; now?: number } = {}
): Promise<ActiveSession | null> {
  const row = await prisma.session.findUnique({ where: { id: sessionId }, select: sessionUserSelect });
  if (!row || row.revokedAt || row.expiresAt.getTime() <= now) return null;
  if (touch) {
    await prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { lastSeenAt: new Date(now) } });
  }
  return { sessionId, user: row.user };
}

export async function revokeSession(sessionId: string, userId?: string) {
  const { count } = await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null, ...(userId && { userId }) },
    data: { revokedAt: new Date() },
  });
  return count > 0;
}

/** Revoke all of a user's sessions, optionally keeping one (the current device). */
export async function revokeUserSessions(userId: string, { except }: { except?: string } = {}) {
  const { count } = await prisma.session.updateMany({
    where: { userId, revokedAt: null, ...(except && { id: { not: except } }) },
    data: { revokedAt: new Date() },
  });
  return count;
}

export async function listActiveSessions(userId: string, now = Date.now()) {
  return prisma.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date(now) } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, createdAt: true, lastSeenAt: true, expiresAt: true, userAgent: true },
  });
}
