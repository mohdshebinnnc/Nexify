import { CredentialsSignin } from "@auth/core/errors";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeUser } from "./fake-prisma";

// The session cookie is simulated; everything behind it (guards, validation,
// hashing, the users table) is the real code running on an in-memory table.
const authMock = vi.fn();
vi.mock("@/lib/auth", () => ({ auth: () => authMock() }));
vi.mock("@/lib/prisma", async () => ({ prisma: (await import("./fake-prisma")).fakeDb.prisma }));

const { POST: registerPOST } = await import("@/app/api/account/register/route");
const { POST: passwordPOST } = await import("@/app/api/account/password/route");
const { GET: sessionsGET, DELETE: sessionsDELETE } = await import("@/app/api/account/sessions/route");
const { DELETE: sessionDELETE } = await import("@/app/api/account/sessions/[id]/route");
const { GET: usersGET } = await import("@/app/api/admin/users/route");
const { PATCH: userPATCH } = await import("@/app/api/admin/users/[id]/route");
const { GET: dashboardGET } = await import("@/app/api/dashboard/route");
const { authenticateWithPassword } = await import("@/lib/auth/credentials");
const { hashPassword } = await import("@/lib/auth/password");
const { createSession, findActiveSession, revokeSession } = await import("@/lib/auth/sessions");
const { resetRateLimits } = await import("@/lib/rate-limit");

const PASSWORD = "a long and unusual phrase";
let ipCounter = 0;

function jsonRequest(url: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost${url}`, {
    method,
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    headers: { "Content-Type": "application/json", "x-forwarded-for": `192.0.2.${++ipCounter}`, ...headers },
  });
}

/** Simulate a signed-in browser: a real session row plus the cookie's claims. */
async function signInAs(user: FakeUser | null) {
  if (!user) {
    authMock.mockResolvedValue(null);
    return "";
  }
  const sessionId = await createSession(user.id, "Mozilla/5.0 (vitest)");
  authMock.mockResolvedValue({ sessionId, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
  return sessionId;
}

async function createUser(email: string, role: "USER" | "ADMIN" = "USER") {
  return fakeDb.insert({ email, role, passwordHash: await hashPassword(PASSWORD), name: email.split("@")[0] });
}

async function canSignIn(email: string, password: string) {
  try {
    await authenticateWithPassword({ email, password });
    return true;
  } catch (error) {
    if (error instanceof CredentialsSignin) return false;
    throw error;
  }
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(async () => {
  fakeDb.reset();
  resetRateLimits();
  await signInAs(null);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("POST /api/account/register", () => {
  it("creates a USER account with a hashed password", async () => {
    const res = await registerPOST(
      jsonRequest("/api/account/register", "POST", { email: " New@Example.com", password: PASSWORD, name: "New" })
    );
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const { user } = await res.json();
    expect(user).toMatchObject({ email: "new@example.com", name: "New", role: "USER" });
    expect(user).not.toHaveProperty("passwordHash");

    const stored = fakeDb.users.get(user.id)!;
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored.passwordHash).not.toContain(PASSWORD);
    expect(await canSignIn("new@example.com", PASSWORD)).toBe(true);
  });

  it("ignores a role sent by the client", async () => {
    const res = await registerPOST(
      jsonRequest("/api/account/register", "POST", { email: "sneaky@example.com", password: PASSWORD, role: "ADMIN" })
    );
    expect((await res.json()).user.role).toBe("USER");
  });

  it("returns 409 for an email that is already registered, in any letter case", async () => {
    await createUser("taken@example.com");
    const res = await registerPOST(
      jsonRequest("/api/account/register", "POST", { email: "TAKEN@example.com", password: PASSWORD })
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "EMAIL_TAKEN" });
    expect(fakeDb.users.size).toBe(1);
  });

  it("returns 409 when two sign-ups race for the same email", async () => {
    await createUser("race@example.com");
    // The pre-check misses (the other request has not committed yet); the unique index catches it.
    fakeDb.prisma.user.findUnique.mockResolvedValueOnce(null);
    const res = await registerPOST(jsonRequest("/api/account/register", "POST", { email: "race@example.com", password: PASSWORD }));
    expect(res.status).toBe(409);
  });

  it.each([
    [{ email: "nope", password: PASSWORD }, /valid email/],
    [{ email: "a@example.com", password: "short" }, /at least 8/],
    [{ email: "a@example.com", password: "password123" }, /too common/],
    [{ email: "a@example.com", password: "nexify-rocks-2026" }, /site name/],
    ["{not json", /valid JSON/],
  ])("returns 400 for invalid input %#", async (body, message) => {
    const res = await registerPOST(jsonRequest("/api/account/register", "POST", body));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(message);
    expect(fakeDb.users.size).toBe(0);
  });

  it("refuses cross-site sign-ups and allows same-origin ones", async () => {
    const body = { email: "x@example.com", password: PASSWORD };
    expect((await registerPOST(jsonRequest("/api/account/register", "POST", body, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect((await registerPOST(jsonRequest("/api/account/register", "POST", body, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await registerPOST(jsonRequest("/api/account/register", "POST", body, { origin: "http://localhost", "sec-fetch-site": "same-origin" }))).status).toBe(201);
  });

  it("rate-limits sign-ups per IP", async () => {
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      const req = jsonRequest("/api/account/register", "POST", { email: `u${i}@example.com`, password: PASSWORD }, { "x-forwarded-for": "203.0.113.7" });
      statuses.push((await registerPOST(req)).status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe("POST /api/account/password", () => {
  it("requires a session", async () => {
    const res = await passwordPOST(jsonRequest("/api/account/password", "POST", { currentPassword: PASSWORD, newPassword: "x" }));
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("UNAUTHENTICATED");
  });

  it("rejects a wrong current password", async () => {
    const user = await createUser("ada@example.com");
    await signInAs(user);
    const res = await passwordPOST(
      jsonRequest("/api/account/password", "POST", { currentPassword: "not it at all", newPassword: "a fresh new phrase" })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("INVALID_PASSWORD");
    expect(await canSignIn("ada@example.com", PASSWORD)).toBe(true);
  });

  it("changes the password, keeps this device and signs out every other one", async () => {
    const user = await createUser("ada@example.com");
    const otherDevice = await createSession(user.id, "phone");
    const thisDevice = await signInAs(user);

    const res = await passwordPOST(
      jsonRequest("/api/account/password", "POST", { currentPassword: PASSWORD, newPassword: "a fresh new phrase" })
    );
    expect(res.status).toBe(200);
    expect((await res.json()).signedOutSessions).toBe(1);

    expect(await canSignIn("ada@example.com", PASSWORD)).toBe(false);
    expect(await canSignIn("ada@example.com", "a fresh new phrase")).toBe(true);
    expect(fakeDb.users.get(user.id)!.passwordChangedAt).toBeInstanceOf(Date);
    expect(await findActiveSession(otherDevice)).toBeNull();
    expect(await findActiveSession(thisDevice)).not.toBeNull();
  });

  it("applies the password policy to the new password", async () => {
    const user = await createUser("ada@example.com");
    await signInAs(user);
    const res = await passwordPOST(
      jsonRequest("/api/account/password", "POST", { currentPassword: PASSWORD, newPassword: "ada@example.com1" })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/email/);
  });
});

describe("/api/account/sessions (session management)", () => {
  it("requires a session", async () => {
    expect((await sessionsGET()).status).toBe(401);
    expect((await sessionsDELETE(jsonRequest("/api/account/sessions", "DELETE"))).status).toBe(401);
  });

  it("lists the user's own active sessions and marks this device", async () => {
    const user = await createUser("ada@example.com");
    const other = await createUser("other@example.com");
    await createSession(other.id, "someone else");
    await createSession(user.id, "phone");
    const current = await signInAs(user);
    const revoked = await createSession(user.id, "old laptop");
    await revokeSession(revoked);

    const { sessions } = await (await sessionsGET()).json();
    expect(sessions).toHaveLength(2);
    expect(sessions.find((s: { current: boolean }) => s.current).id).toBe(current);
    expect(JSON.stringify(sessions)).not.toContain("someone else");
  });

  it("signs out every other device but keeps this one", async () => {
    const user = await createUser("ada@example.com");
    const phone = await createSession(user.id, "phone");
    const current = await signInAs(user);
    const res = await sessionsDELETE(jsonRequest("/api/account/sessions", "DELETE"));
    expect((await res.json()).signedOutSessions).toBe(1);
    expect(await findActiveSession(phone)).toBeNull();
    expect(await findActiveSession(current)).not.toBeNull();
  });

  it("signs out one device, but only the user's own", async () => {
    const user = await createUser("ada@example.com");
    const other = await createUser("other@example.com");
    const phone = await createSession(user.id, "phone");
    const theirs = await createSession(other.id, "theirs");
    await signInAs(user);

    expect((await sessionDELETE(jsonRequest(`/api/account/sessions/${phone}`, "DELETE"), params(phone))).status).toBe(200);
    expect(await findActiveSession(phone)).toBeNull();

    expect((await sessionDELETE(jsonRequest(`/api/account/sessions/${theirs}`, "DELETE"), params(theirs))).status).toBe(404);
    expect(await findActiveSession(theirs)).not.toBeNull();
    expect((await sessionDELETE(jsonRequest("/api/account/sessions/x", "DELETE"), params("x"))).status).toBe(404);
  });

  it("rejects a revoked session on the very next request (server-side logout)", async () => {
    const user = await createUser("ada@example.com");
    const current = await signInAs(user);
    expect((await sessionsGET()).status).toBe(200);
    await revokeSession(current); // what sign-out does
    const res = await sessionsGET(); // the same cookie, replayed
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("UNAUTHENTICATED");
  });

  it("rejects an expired session", async () => {
    const user = await createUser("ada@example.com");
    const current = await signInAs(user);
    fakeDb.sessions.get(current)!.expiresAt = new Date(Date.now() - 1000);
    expect((await sessionsGET()).status).toBe(401);
  });
});

describe("role-based access to admin APIs", () => {
  it("returns 401 to guests and 403 to members", async () => {
    expect((await usersGET()).status).toBe(401);
    await signInAs(await createUser("member@example.com"));
    const res = await usersGET();
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("FORBIDDEN");
  });

  it("lists users for admins without exposing password hashes", async () => {
    const admin = await createUser("admin@example.com", "ADMIN");
    await createUser("member@example.com");
    await signInAs(admin);
    const res = await usersGET();
    expect(res.status).toBe(200);
    const { users } = await res.json();
    expect(users).toHaveLength(2);
    expect(JSON.stringify(users)).not.toMatch(/argon2|passwordHash/);
  });

  it("trusts the database, not the token: a demoted admin loses access at once", async () => {
    const admin = await createUser("admin@example.com", "ADMIN");
    await signInAs(admin); // the session still says ADMIN...
    fakeDb.users.get(admin.id)!.role = "USER"; // ...but the account was demoted
    expect((await usersGET()).status).toBe(403);
  });

  it("lets admins change another user's role", async () => {
    const admin = await createUser("admin@example.com", "ADMIN");
    const member = await createUser("member@example.com");
    await signInAs(admin);
    const res = await userPATCH(jsonRequest(`/api/admin/users/${member.id}`, "PATCH", { role: "ADMIN" }), params(member.id));
    expect(res.status).toBe(200);
    expect(fakeDb.users.get(member.id)!.role).toBe("ADMIN");
  });

  it("blocks members, self-changes, bad roles and unknown users", async () => {
    const admin = await createUser("admin@example.com", "ADMIN");
    const member = await createUser("member@example.com");

    await signInAs(member);
    const asMember = await userPATCH(jsonRequest(`/api/admin/users/${member.id}`, "PATCH", { role: "ADMIN" }), params(member.id));
    expect(asMember.status).toBe(403);
    expect(fakeDb.users.get(member.id)!.role).toBe("USER");

    await signInAs(admin);
    const self = await userPATCH(jsonRequest(`/api/admin/users/${admin.id}`, "PATCH", { role: "USER" }), params(admin.id));
    expect(self.status).toBe(400);
    const badRole = await userPATCH(jsonRequest(`/api/admin/users/${member.id}`, "PATCH", { role: "ROOT" }), params(member.id));
    expect(badRole.status).toBe(400);
    const unknown = "00000000-0000-4000-8000-000000000000";
    expect((await userPATCH(jsonRequest(`/api/admin/users/${unknown}`, "PATCH", { role: "USER" }), params(unknown))).status).toBe(404);
    expect((await userPATCH(jsonRequest("/api/admin/users/1", "PATCH", { role: "USER" }), params("1"))).status).toBe(404);
    const crossSite = jsonRequest(`/api/admin/users/${member.id}`, "PATCH", { role: "ADMIN" }, { "sec-fetch-site": "cross-site" });
    expect((await userPATCH(crossSite, params(member.id))).status).toBe(403);
    expect(fakeDb.users.get(member.id)!.role).toBe("USER");
  });

  it("protects the dashboard API from guests", async () => {
    const res = await dashboardGET();
    expect(res.status).toBe(401);
  });
});
