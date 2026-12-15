/**
 * Account operations behind the /api/account and /api/admin routes.
 */
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import type { Role } from "@/lib/auth/roles";
import { revokeUserSessions } from "@/lib/auth/sessions";
import { ApiError } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const publicUser = { id: true, email: true, name: true, role: true, createdAt: true } as const;

const emailTaken = () =>
  new ApiError("An account with this email already exists. Sign in instead.", 409, "EMAIL_TAKEN");

/** Prisma's unique-constraint violation, matched by code so it works with any driver adapter. */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}

/** Create a USER account. Roles are never taken from the request. */
export async function registerUser(input: { email: string; password: string; name: string | null }) {
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw emailTaken();

  const passwordHash = await hashPassword(input.password);
  try {
    return await prisma.user.create({
      data: { email: input.email, name: input.name, passwordHash, role: "USER" },
      select: publicUser,
    });
  } catch (error) {
    // Two sign-ups for the same email at the same moment: the unique index decides.
    if (isUniqueViolation(error)) throw emailTaken();
    throw error;
  }
}

export async function getAccount(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { ...publicUser, lastLoginAt: true, passwordChangedAt: true },
  });
}

/**
 * Change the password after re-checking the current one. Every other session
 * is revoked (anyone who knew the old password is signed out); the device
 * making the change stays signed in, as it just proved the current password.
 */
export async function changePassword(
  userId: string,
  currentSessionId: string,
  currentPassword: string,
  newPassword: string
) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user) throw new ApiError("Account not found.", 404, "NOT_FOUND");
  if (!(await verifyPassword(user.passwordHash, currentPassword))) {
    throw new ApiError("Your current password is incorrect.", 400, "INVALID_PASSWORD");
  }
  await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash: await hashPassword(newPassword),
      passwordChangedAt: new Date(),
      failedLoginAttempts: 0,
      lastFailedLoginAt: null,
      lockedUntil: null,
    },
  });
  return revokeUserSessions(userId, { except: currentSessionId });
}

export const ADMIN_USER_LIST_LIMIT = 200;

export async function listUsers() {
  const users = await prisma.user.findMany({
    select: { ...publicUser, lastLoginAt: true, lockedUntil: true },
    orderBy: { createdAt: "desc" },
    take: ADMIN_USER_LIST_LIMIT,
  });
  const counts = users.length
    ? await prisma.analysisHistory.groupBy({
        by: ["userId"],
        where: { userId: { in: users.map((u) => u.id) } },
        _count: { _all: true },
      })
    : [];
  const byUser = new Map(counts.map((c) => [c.userId, c._count._all]));
  return users.map((u) => ({ ...u, analyses: byUser.get(u.id) ?? 0 }));
}

export async function setUserRole(userId: string, role: Role) {
  const { count } = await prisma.user.updateMany({ where: { id: userId }, data: { role } });
  if (count === 0) throw new ApiError("User not found.", 404, "NOT_FOUND");
  return prisma.user.findUnique({ where: { id: userId }, select: publicUser });
}
