/**
 * Input parsing for authentication and account endpoints. Pure functions;
 * invalid input throws ValidationError (HTTP 400) with a user-facing message.
 */
import { ValidationError } from "@/lib/validation";
import { PASSWORD_MAX_LENGTH, passwordProblems } from "@/lib/auth/password-policy";
import { isRole, type Role } from "@/lib/auth/roles";

export const EMAIL_MAX_LENGTH = 254;
export const NAME_MAX_LENGTH = 60;

// WHATWG "valid email address" syntax, plus a dot in the domain. ASCII only:
// this rules out look-alike Unicode characters (e.g. a full-width "＠").
const EMAIL_PATTERN =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

function asObject(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("Request body must be a JSON object.");
  }
  return body as Record<string, unknown>;
}

/** Trimmed and lower-cased, so "Ada@Example.com " and "ada@example.com" are one account. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** A normalised email, or null when the value is not a plausible address. */
export function parseEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = normalizeEmail(value);
  if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) return null;
  if (email.split("@")[0].length > 64) return null;
  return email;
}

function requireEmail(value: unknown): string {
  const email = parseEmail(value);
  if (!email) throw new ValidationError("Enter a valid email address.");
  return email;
}

/** Optional display name: control characters removed, whitespace collapsed. */
export function parseName(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new ValidationError("Name must be text.");
  const name = value.replace(/\p{C}/gu, "").replace(/\s+/g, " ").trim();
  if (!name) return null;
  if (Array.from(name).length > NAME_MAX_LENGTH) {
    throw new ValidationError(`Name must be ${NAME_MAX_LENGTH} characters or fewer.`);
  }
  return name;
}

function requireNewPassword(value: unknown, context: { email?: string | null; name?: string | null }): string {
  if (typeof value !== "string" || !value) throw new ValidationError("Choose a password.");
  const problems = passwordProblems(value, context);
  if (problems.length) throw new ValidationError(problems[0]);
  return value;
}

/** Body of POST /api/account/register. A role is never accepted from the client. */
export function parseRegisterRequest(body: unknown): { email: string; password: string; name: string | null } {
  const obj = asObject(body);
  const email = requireEmail(obj.email);
  const name = parseName(obj.name);
  const password = requireNewPassword(obj.password, { email, name });
  return { email, name, password };
}

/**
 * Credentials submitted to the sign-in endpoint. Returns null instead of
 * throwing: every malformed attempt gets the same generic "invalid
 * credentials" answer as a wrong password.
 */
export function parseCredentials(input: unknown): { email: string; password: string } | null {
  if (!input || typeof input !== "object") return null;
  const { email, password } = input as Record<string, unknown>;
  const parsedEmail = parseEmail(email);
  if (!parsedEmail || typeof password !== "string") return null;
  if (!password || Array.from(password).length > PASSWORD_MAX_LENGTH) return null;
  return { email: parsedEmail, password };
}

/** Body of POST /api/account/password. */
export function parseChangePasswordRequest(
  body: unknown,
  context: { email: string; name: string | null }
): { currentPassword: string; newPassword: string } {
  const obj = asObject(body);
  if (typeof obj.currentPassword !== "string" || !obj.currentPassword) {
    throw new ValidationError("Enter your current password.");
  }
  if (Array.from(obj.currentPassword).length > PASSWORD_MAX_LENGTH) {
    throw new ValidationError("Your current password is incorrect.");
  }
  const newPassword = requireNewPassword(obj.newPassword, context);
  if (newPassword === obj.currentPassword) {
    throw new ValidationError("Your new password must be different from the current one.");
  }
  return { currentPassword: obj.currentPassword, newPassword };
}

/** Body of PATCH /api/admin/users/:id. */
export function parseRoleUpdate(body: unknown): { role: Role } {
  const obj = asObject(body);
  if (!isRole(obj.role)) throw new ValidationError("Role must be USER or ADMIN.");
  return { role: obj.role };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** User ids are UUIDs; anything else can never match a row. */
export function isUserId(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}
