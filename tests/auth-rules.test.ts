import { describe, expect, it } from "vitest";
import { signInErrorMessage, signInNotice } from "@/lib/auth/messages";
import { passwordProblems } from "@/lib/auth/password-policy";
import { safeCallbackUrl } from "@/lib/auth/redirect";
import { can, protectedPageFor } from "@/lib/auth/roles";
import {
  isUserId,
  parseChangePasswordRequest,
  parseCredentials,
  parseEmail,
  parseName,
  parseRegisterRequest,
  parseRoleUpdate,
} from "@/lib/auth/validation";
import { ValidationError } from "@/lib/validation";

describe("password policy", () => {
  it("accepts a long, uncommon password", () => {
    expect(passwordProblems("correct horse battery staple")).toEqual([]);
    expect(passwordProblems("Tr0ub4dor&3x")).toEqual([]);
  });

  it.each([
    ["too short", "abc123", /at least 8/],
    ["too long", "x".repeat(129), /at most 128/],
    ["common", "password123", /too common/],
    ["common, any case", "PassWord1", /too common/],
    ["repeated character", "aaaaaaaaaa", /too common/],
    ["sequence", "12345678", /too common/],
    ["reverse sequence", "hgfedcba", /too common/],
    ["site name", "my-nexify-pass", /site name/],
  ])("rejects a %s password", (_label, password, message) => {
    expect(passwordProblems(password).join(" ")).toMatch(message);
  });

  it("rejects passwords containing the user's email or name", () => {
    expect(passwordProblems("ada.lovelace2024", { email: "ada.lovelace@example.com" })).toHaveLength(1);
    expect(passwordProblems("graceHopper!99", { name: "Grace Hopper" })).toHaveLength(1);
    expect(passwordProblems("xx-al@example.com-xx", { email: "al@example.com" })).toHaveLength(1);
    // Very short local parts are not treated as context words on their own.
    expect(passwordProblems("bob-likes-rust-a-lot", { email: "al@example.com" })).toEqual([]);
  });

  it("counts characters, not UTF-16 code units", () => {
    expect(passwordProblems("🔒🔑🗝️🔐🔓🛡️🧩🎲")).toEqual([]);
    // 4 characters but 8 UTF-16 code units: still too short.
    expect(passwordProblems("🔒🔑🔐🔓").join(" ")).toMatch(/at least 8/);
  });
});

describe("email, name and request validation", () => {
  it("normalises email case and whitespace", () => {
    expect(parseEmail("  Ada@Example.COM ")).toBe("ada@example.com");
  });

  it.each([
    "not-an-email",
    "ada@localhost",
    "ada @example.com",
    "ada@exa mple.com",
    "ada＠example.com", // full-width at sign (homoglyph)
    "ädä@example.com",
    `${"a".repeat(65)}@example.com`,
    `a@${"b".repeat(250)}.com`,
    "",
  ])("rejects %j", (value) => {
    expect(parseEmail(value)).toBeNull();
  });

  it("cleans display names", () => {
    expect(parseName("  Ada \n  Lovelace\u0000 ")).toBe("Ada Lovelace");
    expect(parseName("   ")).toBeNull();
    expect(parseName(undefined)).toBeNull();
    expect(() => parseName("x".repeat(61))).toThrow(ValidationError);
    expect(() => parseName(42)).toThrow(ValidationError);
  });

  it("parses a sign-up request and never accepts a role", () => {
    const parsed = parseRegisterRequest({
      email: "New@Example.com",
      password: "a sensible passphrase",
      name: "New User",
      role: "ADMIN",
    });
    expect(parsed).toEqual({ email: "new@example.com", password: "a sensible passphrase", name: "New User" });
    expect(parsed).not.toHaveProperty("role");
  });

  it.each([
    [{ email: "bad", password: "a sensible passphrase" }, /valid email/],
    [{ email: "a@b.co" }, /Choose a password/],
    [{ email: "a@b.co", password: "short" }, /at least 8/],
    [{ email: "a@b.co", password: "password1" }, /too common/],
    [[], /JSON object/],
  ])("rejects an invalid sign-up %#", (body, message) => {
    expect(() => parseRegisterRequest(body)).toThrow(message);
  });

  it("treats malformed sign-in input as invalid credentials, without throwing", () => {
    expect(parseCredentials({ email: "A@B.co", password: "x" })).toEqual({ email: "a@b.co", password: "x" });
    expect(parseCredentials({ email: "a@b.co" })).toBeNull();
    expect(parseCredentials({ email: ["a@b.co"], password: "x" })).toBeNull();
    expect(parseCredentials({ email: "a@b.co", password: "x".repeat(129) })).toBeNull();
    expect(parseCredentials(null)).toBeNull();
  });

  it("validates password changes", () => {
    const ctx = { email: "ada@example.com", name: null };
    expect(parseChangePasswordRequest({ currentPassword: "old one here", newPassword: "brand new phrase" }, ctx))
      .toEqual({ currentPassword: "old one here", newPassword: "brand new phrase" });
    expect(() => parseChangePasswordRequest({ newPassword: "brand new phrase" }, ctx)).toThrow(/current password/);
    expect(() => parseChangePasswordRequest({ currentPassword: "same phrase here", newPassword: "same phrase here" }, ctx))
      .toThrow(/different/);
    expect(() => parseChangePasswordRequest({ currentPassword: "x", newPassword: "12345678" }, ctx)).toThrow(/too common/);
  });

  it("validates role updates and user ids", () => {
    expect(parseRoleUpdate({ role: "ADMIN" })).toEqual({ role: "ADMIN" });
    expect(() => parseRoleUpdate({ role: "SUPERUSER" })).toThrow(/USER or ADMIN/);
    expect(() => parseRoleUpdate({ role: "admin" })).toThrow();
    expect(isUserId("3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e")).toBe(true);
    expect(isUserId("guest-123")).toBe(false);
    expect(isUserId("1 OR 1=1")).toBe(false);
  });
});

describe("roles and permissions", () => {
  it("lets guests use the public tutor features only", () => {
    expect(can("GUEST", "code:analyze")).toBe(true);
    expect(can("GUEST", "code:run")).toBe(true);
    expect(can("GUEST", "share:view")).toBe(true);
    expect(can("GUEST", "share:create")).toBe(false);
    expect(can("GUEST", "history:read")).toBe(false);
    expect(can("GUEST", "account:manage")).toBe(false);
  });

  it("gives members their own data but no administration", () => {
    for (const p of ["history:read", "history:delete", "dashboard:read", "share:create", "account:manage"] as const) {
      expect(can("USER", p)).toBe(true);
    }
    expect(can("USER", "admin:users:read")).toBe(false);
    expect(can("USER", "admin:users:update")).toBe(false);
  });

  it("gives admins everything", () => {
    expect(can("ADMIN", "admin:users:update")).toBe(true);
    expect(can("ADMIN", "history:read")).toBe(true);
  });

  it("matches protected pages by path segment", () => {
    expect(protectedPageFor("/admin")?.permission).toBe("admin:users:read");
    expect(protectedPageFor("/history/42")?.permission).toBe("history:read");
    expect(protectedPageFor("/administer")).toBeNull();
    expect(protectedPageFor("/")).toBeNull();
    expect(protectedPageFor("/share/abc")).toBeNull();
  });
});

describe("safeCallbackUrl (open-redirect protection)", () => {
  it.each([
    [undefined, "/"],
    ["/history", "/history"],
    ["/history?x=1#top", "/history?x=1#top"],
    ["http://localhost:3000/dashboard", "/dashboard"],
    ["https://evil.example/steal", "/steal"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["\\\\evil.example", "/"],
    ["javascript:alert(1)", "/"],
    ["https://evil.example//other.example", "/"],
    ["/auth/signin", "/"],
    ["/api/history", "/"],
    [["/dashboard", "/x"], "/dashboard"],
  ])("%j → %j", (input, expected) => {
    expect(safeCallbackUrl(input as string | string[] | undefined)).toBe(expected);
  });
});

describe("sign-in messages", () => {
  it("maps provider codes and errors to friendly text", () => {
    expect(signInErrorMessage("CredentialsSignin", "invalid_credentials")).toBe("Incorrect email or password.");
    expect(signInErrorMessage("CredentialsSignin", "locked")).toMatch(/locked for 15 minutes/);
    expect(signInErrorMessage("SessionExpired")).toMatch(/expired/);
    expect(signInErrorMessage("Something")).toBe("Sign-in failed. Please try again.");
    expect(signInErrorMessage(null)).toBeNull();
    expect(signInNotice("password-changed")).toMatch(/new password/);
    expect(signInNotice("<script>")).toBeNull();
  });
});
