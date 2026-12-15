import { CredentialsSignin } from "@auth/core/errors";
import { hash } from "@node-rs/argon2";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./fake-prisma";

vi.mock("@/lib/prisma", async () => ({ prisma: (await import("./fake-prisma")).fakeDb.prisma }));

const { HASH_OPTIONS, hashPassword, needsRehash, verifyPassword } = await import("@/lib/auth/password");
const { authenticateWithPassword, LOCKOUT_MS, LOCKOUT_WINDOW_MS, MAX_FAILED_LOGINS } = await import("@/lib/auth/credentials");
const { refreshSessionToken, tokenForUser, SESSION_ABSOLUTE_MAX_AGE_SECONDS, SESSION_REVALIDATE_SECONDS } =
  await import("@/lib/auth/token");
const { MAX_SESSIONS_PER_USER } = await import("@/lib/auth/sessions");
const { resetRateLimits } = await import("@/lib/rate-limit");

const PASSWORD = "a long and unusual phrase";
const requestFrom = (ip: string) =>
  new Request("http://localhost/api/auth/callback/credentials", {
    headers: { "x-forwarded-for": ip, "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/131.0" },
  });

let ipCounter = 0;
const freshIp = () => `198.51.100.${++ipCounter}`;

async function attempt(email: string, password: string, now = Date.now(), ip = freshIp()) {
  try {
    return { user: await authenticateWithPassword({ email, password }, requestFrom(ip), now), code: null };
  } catch (error) {
    if (error instanceof CredentialsSignin) return { user: null, code: error.code };
    throw error;
  }
}

beforeEach(() => {
  fakeDb.reset();
  resetRateLimits();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("password hashing (Argon2id)", () => {
  it("produces salted Argon2id hashes with the OWASP baseline parameters", async () => {
    const a = await hashPassword(PASSWORD);
    const b = await hashPassword(PASSWORD);
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(a).not.toBe(b); // unique salt per hash
    expect(a).not.toContain(PASSWORD);
  });

  it("verifies only the right password", async () => {
    const stored = await hashPassword(PASSWORD);
    expect(await verifyPassword(stored, PASSWORD)).toBe(true);
    expect(await verifyPassword(stored, PASSWORD.toUpperCase())).toBe(false);
    expect(await verifyPassword(stored, "")).toBe(false);
    expect(await verifyPassword("not-a-hash", PASSWORD)).toBe(false);
  });

  it("normalises Unicode so equivalent input matches (NFKC)", async () => {
    const stored = await hashPassword("ﬁrst-class café passphrase"); // "ﬁ" ligature
    expect(await verifyPassword(stored, "first-class café passphrase")).toBe(true);
  });

  it("flags hashes made with weaker settings for an upgrade", async () => {
    expect(needsRehash(await hashPassword(PASSWORD))).toBe(false);
    expect(needsRehash(await hash(PASSWORD, { ...HASH_OPTIONS, memoryCost: 4096 }))).toBe(true);
    expect(needsRehash("$2b$10$abcdefghijklmnopqrstuv")).toBe(true); // bcrypt or garbage
  });
});

describe("authenticateWithPassword", () => {
  async function seed(overrides: Parameters<typeof fakeDb.insert>[0] extends infer T ? Partial<T> : never = {}) {
    return fakeDb.insert({ email: "ada@example.com", passwordHash: await hashPassword(PASSWORD), name: "Ada", ...overrides });
  }

  it("returns the account and opens a server-side session for correct credentials", async () => {
    const user = await seed({ role: "ADMIN" });
    const result = await attempt("ADA@example.com ", PASSWORD);
    expect(result.user).toMatchObject({ id: user.id, email: "ada@example.com", name: "Ada", role: "ADMIN" });
    expect(fakeDb.users.get(user.id)!.lastLoginAt).toBeInstanceOf(Date);

    const session = fakeDb.sessions.get(result.user!.sessionId)!;
    expect(session).toMatchObject({ userId: user.id, revokedAt: null });
    expect(session.userAgent).toContain("Chrome");
    expect(session.expiresAt.getTime() - session.createdAt.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it("opens no session when the password is wrong", async () => {
    await seed();
    await attempt("ada@example.com", "wrong password");
    expect(fakeDb.sessions.size).toBe(0);
  });

  it(`keeps at most ${MAX_SESSIONS_PER_USER} live sessions per account`, async () => {
    const user = await seed();
    for (let i = 0; i < MAX_SESSIONS_PER_USER + 2; i++) await attempt("ada@example.com", PASSWORD, Date.now() + i);
    const live = [...fakeDb.sessions.values()].filter((s) => s.userId === user.id && !s.revokedAt);
    expect(live).toHaveLength(MAX_SESSIONS_PER_USER);
  });

  it("throws Auth.js CredentialsSignin errors with a safe code", async () => {
    await seed();
    const error = await authenticateWithPassword({ email: "ada@example.com", password: "wrong" }).catch((e) => e);
    expect(error).toBeInstanceOf(CredentialsSignin);
    expect(error.type).toBe("CredentialsSignin");
    expect(error.code).toBe("invalid_credentials");
  });

  it("gives the same answer for an unknown email and a wrong password", async () => {
    await seed();
    expect((await attempt("nobody@example.com", PASSWORD)).code).toBe("invalid_credentials");
    expect((await attempt("ada@example.com", "wrong password")).code).toBe("invalid_credentials");
  });

  it.each([
    [{ email: "ada@example.com" }],
    [{ password: PASSWORD }],
    [{ email: "not an email", password: PASSWORD }],
    [{ email: { $ne: null }, password: PASSWORD }],
    [null],
  ])("rejects malformed input %j as invalid credentials", async (input) => {
    await seed();
    const error = await authenticateWithPassword(input, requestFrom(freshIp())).catch((e) => e);
    expect(error.code).toBe("invalid_credentials");
  });

  it(`locks the account for 15 minutes after ${MAX_FAILED_LOGINS} failures in a row`, async () => {
    const user = await seed();
    const t0 = Date.now();
    const codes = [];
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) codes.push((await attempt("ada@example.com", `wrong ${i}`, t0 + i)).code);
    expect(codes).toEqual([...Array(MAX_FAILED_LOGINS - 1).fill("invalid_credentials"), "locked"]);
    expect(fakeDb.users.get(user.id)!.lockedUntil!.getTime()).toBe(t0 + MAX_FAILED_LOGINS - 1 + LOCKOUT_MS);

    // Even the right password is refused while locked, without being checked.
    expect((await attempt("ada@example.com", PASSWORD, t0 + 60_000)).code).toBe("locked");

    // After the lock expires the real owner gets in, and the counter is cleared.
    const later = await attempt("ada@example.com", PASSWORD, t0 + LOCKOUT_MS + 10_000);
    expect(later.user?.id).toBe(user.id);
    expect(fakeDb.users.get(user.id)).toMatchObject({ failedLoginAttempts: 0, lockedUntil: null });
  });

  it("forgets old failures outside the counting window", async () => {
    const user = await seed();
    const t0 = Date.now();
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) await attempt("ada@example.com", "wrong", t0);
    const result = await attempt("ada@example.com", "wrong", t0 + LOCKOUT_WINDOW_MS + 1);
    expect(result.code).toBe("invalid_credentials");
    expect(fakeDb.users.get(user.id)!.failedLoginAttempts).toBe(1);
  });

  it("resets the failure counter after a successful sign-in", async () => {
    const user = await seed();
    await attempt("ada@example.com", "wrong");
    await attempt("ada@example.com", "wrong");
    await attempt("ada@example.com", PASSWORD);
    expect(fakeDb.users.get(user.id)!.failedLoginAttempts).toBe(0);
  });

  it("throttles many attempts from one IP and against one email", async () => {
    await seed();
    const ip = "203.0.113.50";
    const fromIp = [];
    for (let i = 0; i < 31; i++) fromIp.push((await attempt(`user${i}@example.com`, "x", Date.now(), ip)).code);
    expect(fromIp[29]).toBe("invalid_credentials");
    expect(fromIp[30]).toBe("rate_limited");

    resetRateLimits();
    const forEmail = [];
    for (let i = 0; i < 11; i++) forEmail.push((await attempt("someone@example.com", "x")).code);
    expect(forEmail[9]).toBe("invalid_credentials");
    expect(forEmail[10]).toBe("rate_limited");
  });

  it("reports 'unavailable' (not 'wrong password') when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeDb.prisma.user.findUnique.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
    expect((await attempt("ada@example.com", PASSWORD)).code).toBe("unavailable");
  });

  it("upgrades a hash made with weaker settings on successful sign-in", async () => {
    const weak = await hash(PASSWORD, { ...HASH_OPTIONS, memoryCost: 4096 });
    const user = await seed({ passwordHash: weak });
    await attempt("ada@example.com", PASSWORD);
    const upgraded = fakeDb.users.get(user.id)!.passwordHash;
    expect(upgraded).not.toBe(weak);
    expect(upgraded).toContain("m=19456");
  });
});

describe("session tokens", () => {
  const id = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
  const sid = "0b9d3c62-1f6a-4e0b-9a51-7c2d8e4f6a10";
  const user = { id, email: "ada@example.com", name: "Ada", role: "USER" as "USER" | "ADMIN", sessionId: sid };
  const now = 1_800_000_000;
  const load = vi.fn();
  const active = (overrides: Partial<typeof user> = {}) => ({
    sessionId: sid,
    user: { id, email: user.email, name: user.name, role: user.role, ...overrides },
  });

  beforeEach(() => {
    load.mockReset();
    load.mockResolvedValue(active());
  });

  it("carries identity, role and the session id, never secrets", () => {
    const token = tokenForUser(user, now);
    expect(token).toEqual({ sub: id, sid, email: user.email, name: "Ada", role: "USER", authTime: now, checkedAt: now });
    expect(JSON.stringify(token)).not.toMatch(/argon|hash|password/i);
  });

  it("skips the database while the token was checked recently", async () => {
    const token = tokenForUser(user, now);
    expect(await refreshSessionToken(token, load, { now: now + SESSION_REVALIDATE_SECONDS - 1 })).toBe(token);
    expect(load).not.toHaveBeenCalled();
  });

  it("re-checks stale tokens against the session row and picks up role and name changes", async () => {
    load.mockResolvedValue(active({ name: "Ada L.", role: "ADMIN" }));
    const later = now + SESSION_REVALIDATE_SECONDS + 1;
    const refreshed = await refreshSessionToken(tokenForUser(user, now), load, { now: later });
    expect(load).toHaveBeenCalledWith(sid);
    expect(refreshed).toMatchObject({ role: "ADMIN", name: "Ada L.", checkedAt: later, authTime: now });
  });

  it("ends the session when its row was revoked, expired or deleted", async () => {
    load.mockResolvedValue(null);
    expect(await refreshSessionToken(tokenForUser(user, now), load, { now: now + 120 })).toBeNull();
  });

  it("ends the session if the row belongs to a different account", async () => {
    load.mockResolvedValue({ sessionId: sid, user: { ...active().user, id: "11111111-1111-4111-8111-111111111111" } });
    expect(await refreshSessionToken(tokenForUser(user, now), load, { now: now + 120 })).toBeNull();
  });

  it("enforces the absolute lifetime even for active sessions", async () => {
    const token = { ...tokenForUser(user, now), checkedAt: now + SESSION_ABSOLUTE_MAX_AGE_SECONDS };
    expect(await refreshSessionToken(token, load, { now: now + SESSION_ABSOLUTE_MAX_AGE_SECONDS + 1 })).toBeNull();
  });

  it("rejects tokens from the old guest/OAuth sign-in", async () => {
    expect(await refreshSessionToken({ sub: "guest-123", name: "Guest" }, load, { now })).toBeNull();
    expect(await refreshSessionToken({ sub: id, dbUserId: "7" } as never, load, { now })).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("keeps the session through a database outage and retries next time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    load.mockRejectedValue(new Error("db down"));
    const token = tokenForUser(user, now);
    expect(await refreshSessionToken(token, load, { now: now + 120 })).toBe(token);
  });

  it("re-checks immediately when forced (client update())", async () => {
    await refreshSessionToken(tokenForUser(user, now), load, { now: now + 1, force: true });
    expect(load).toHaveBeenCalledTimes(1);
  });
});
