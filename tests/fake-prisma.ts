/**
 * A small in-memory stand-in for the Prisma `user` and `session` tables,
 * implementing just the calls the auth code makes. Lets route tests run real
 * validation, hashing, lockout and session logic without a database.
 */
import { randomUUID } from "node:crypto";
import { vi } from "vitest";

export interface FakeUser {
  id: string;
  email: string;
  name: string | null;
  passwordHash: string;
  role: "USER" | "ADMIN";
  failedLoginAttempts: number;
  lastFailedLoginAt: Date | null;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  passwordChangedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface FakeSession {
  id: string;
  userId: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  userAgent: string | null;
}

type Where = { id?: string; email?: string };
type Select = Record<string, boolean> | undefined;
type SessionSelect = Record<string, boolean | { select: Select }> | undefined;

/** Minimal Prisma `where` matching for sessions: equality, null, {not}, {in}, {lt}, {gt}, OR. */
function matches(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === "OR") return (cond as Record<string, unknown>[]).some((w) => matches(row, w));
    const value = row[key];
    if (cond === null) return value === null;
    if (cond instanceof Date) return value instanceof Date && value.getTime() === cond.getTime();
    if (cond && typeof cond === "object") {
      const c = cond as { not?: unknown; in?: unknown[]; lt?: Date; gt?: Date };
      if ("not" in c && value === c.not) return false;
      if (c.in && !c.in.includes(value)) return false;
      if (c.lt && !(value instanceof Date && value < c.lt)) return false;
      if (c.gt && !(value instanceof Date && value > c.gt)) return false;
      return true;
    }
    return value === cond;
  });
}

function createFakePrisma() {
  const users = new Map<string, FakeUser>();
  const sessions = new Map<string, FakeSession>();

  const find = (where: Where) =>
    where.id !== undefined ? users.get(where.id) : [...users.values()].find((u) => u.email === where.email);

  const pick = (row: FakeUser, select: Select) =>
    select
      ? Object.fromEntries(Object.keys(select).filter((k) => select[k]).map((k) => [k, row[k as keyof FakeUser]]))
      : { ...row };

  const apply = (row: FakeUser, data: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      const record = row as unknown as Record<string, unknown>;
      if (value && typeof value === "object" && "increment" in value) {
        record[key] = (record[key] as number) + (value as { increment: number }).increment;
      } else {
        record[key] = value;
      }
    }
    row.updatedAt = new Date();
  };

  const prisma = {
    user: {
      findUnique: vi.fn(async ({ where, select }: { where: Where; select?: Select }) => {
        const row = find(where);
        return row ? pick(row, select) : null;
      }),
      create: vi.fn(async ({ data, select }: { data: Partial<FakeUser>; select?: Select }) => {
        if ([...users.values()].some((u) => u.email === data.email)) {
          throw Object.assign(new Error("Unique constraint failed on email"), { code: "P2002" });
        }
        const now = new Date();
        const row: FakeUser = {
          id: randomUUID(),
          name: null,
          passwordHash: "",
          role: "USER",
          failedLoginAttempts: 0,
          lastFailedLoginAt: null,
          lockedUntil: null,
          lastLoginAt: null,
          passwordChangedAt: null,
          createdAt: now,
          updatedAt: now,
          email: "",
          ...data,
        };
        users.set(row.id, row);
        return pick(row, select);
      }),
      update: vi.fn(async ({ where, data, select }: { where: Where; data: Record<string, unknown>; select?: Select }) => {
        const row = find(where);
        if (!row) throw Object.assign(new Error("Record not found"), { code: "P2025" });
        apply(row, data);
        return pick(row, select);
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
        const row = find(where);
        if (!row) return { count: 0 };
        apply(row, data);
        return { count: 1 };
      }),
      findMany: vi.fn(async ({ select, take }: { select?: Select; take?: number }) =>
        [...users.values()]
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, take)
          .map((row) => pick(row, select))
      ),
    },
    session: {
      create: vi.fn(async ({ data, select }: { data: Partial<FakeSession> & { userId: string; expiresAt: Date }; select?: Select }) => {
        const now = new Date();
        const row: FakeSession = { id: randomUUID(), createdAt: now, lastSeenAt: now, revokedAt: null, userAgent: null, ...data };
        sessions.set(row.id, row);
        return select ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k as keyof FakeSession]])) : { ...row };
      }),
      findUnique: vi.fn(async ({ where, select }: { where: { id: string }; select?: SessionSelect }) => {
        const row = sessions.get(where.id);
        if (!row) return null;
        if (!select) return { ...row };
        return Object.fromEntries(
          Object.entries(select).map(([k, v]) => {
            if (k === "user" && typeof v === "object") {
              const user = users.get(row.userId);
              return [k, user ? pick(user, v.select) : null];
            }
            return [k, row[k as keyof FakeSession]];
          })
        );
      }),
      findMany: vi.fn(async ({ where, select }: { where: Record<string, unknown>; select?: Select }) =>
        [...sessions.values()]
          .filter((r) => matches(r as unknown as Record<string, unknown>, where))
          .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime())
          .map((r) => (select ? Object.fromEntries(Object.keys(select).map((k) => [k, r[k as keyof FakeSession]])) : { ...r }))
      ),
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Partial<FakeSession> }) => {
        let count = 0;
        for (const r of sessions.values()) {
          if (matches(r as unknown as Record<string, unknown>, where)) {
            Object.assign(r, data);
            count++;
          }
        }
        return { count };
      }),
      deleteMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        let count = 0;
        for (const [id, r] of sessions) {
          if (matches(r as unknown as Record<string, unknown>, where)) {
            sessions.delete(id);
            count++;
          }
        }
        return { count };
      }),
    },
    analysisHistory: {
      groupBy: vi.fn(async () => [] as { userId: string; _count: { _all: number } }[]),
    },
  };

  return {
    prisma,
    users,
    sessions,
    reset() {
      users.clear();
      sessions.clear();
    },
    /** Insert a user directly (bypassing sign-up), e.g. to seed an admin. */
    insert(row: Partial<FakeUser> & { email: string; passwordHash: string }) {
      const now = new Date();
      const user: FakeUser = {
        id: randomUUID(),
        name: null,
        role: "USER",
        failedLoginAttempts: 0,
        lastFailedLoginAt: null,
        lockedUntil: null,
        lastLoginAt: null,
        passwordChangedAt: null,
        createdAt: now,
        updatedAt: now,
        ...row,
      };
      users.set(user.id, user);
      return user;
    },
  };
}

/** One shared instance per test file (vi.mock factories import it lazily). */
export const fakeDb = createFakePrisma();
