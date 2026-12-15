/**
 * Password rules, shared by the sign-up form (live hints) and the server
 * (enforcement). Follows NIST SP 800-63B and OWASP ASVS: a length minimum,
 * a block-list of common and context-specific passwords, and no arbitrary
 * composition rules ("must contain a symbol"), which make passwords harder
 * to remember without making them meaningfully harder to guess.
 */

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * Frequently breached passwords that would otherwise pass the length rule.
 * Compared case-insensitively. Not exhaustive: a production deployment could
 * add a breached-password API check on top.
 */
const COMMON_PASSWORDS = new Set([
  "password", "password1", "password12", "password123", "password1234", "password!",
  "password1!", "passw0rd", "p@ssw0rd", "p@ssword", "p@ssword1", "pa$$word", "passwort",
  "12345678", "123456789", "1234567890", "0123456789", "11111111", "00000000", "88888888",
  "87654321", "12341234", "11223344", "123123123", "123456789a", "12345678a", "1234567a",
  "aa123456", "a1234567", "abc12345", "abcd1234", "abcdefgh", "1234abcd", "1234qwer",
  "qwertyui", "qwertyuiop", "qwerty12", "qwerty123", "qwerty1234", "1qaz2wsx", "1q2w3e4r",
  "1q2w3e4r5t", "q1w2e3r4", "q1w2e3r4t5", "zaq12wsx", "zaq1zaq1", "asdfghjk", "asdfghjkl",
  "asdf1234", "zxcvbnm1", "zxcvbnm123", "123qweasd", "qweasdzxc", "iloveyou", "iloveyou1",
  "iloveyou2", "sunshine", "sunshine1", "princess", "princess1", "football", "football1",
  "baseball", "basketball", "welcome1", "welcome123", "letmein1", "letmein123", "trustno1",
  "superman", "superman1", "batman123", "starwars", "dragon123", "master123", "monkey123",
  "shadow123", "michael1", "jennifer", "jordan23", "computer", "computer1", "internet",
  "whatever", "freedom1", "changeme", "changeme1", "changeme123", "default1", "secret123",
  "admin123", "admin1234", "administrator", "welcome", "loveyou1", "charlie1", "chocolate",
  "butterfly", "liverpool", "manchester", "midnight", "mustang1", "pokemon1", "minecraft",
  "fortnite", "samsung1", "google123", "test1234", "testtest", "qazwsxedc", "letmein!",
]);

/** NIST recommends normalising Unicode so the same password typed on different keyboards matches. */
export function normalizePassword(password: string): string {
  return password.normalize("NFKC");
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

/** True for "aaaaaaaa", "12345678", "abcdefgh", "87654321". */
function isTrivialSequence(value: string): boolean {
  const chars = Array.from(value.toLowerCase());
  if (chars.length < 2) return false;
  if (chars.every((c) => c === chars[0])) return true;
  const codes = chars.map((c) => c.codePointAt(0)!);
  const step = codes[1] - codes[0];
  if (Math.abs(step) !== 1) return false;
  return codes.every((code, i) => i === 0 || code - codes[i - 1] === step);
}

export interface PasswordContext {
  email?: string | null;
  name?: string | null;
}

/**
 * Every rule the password breaks, as user-facing sentences. Empty means the
 * password is acceptable.
 */
export function passwordProblems(rawPassword: string, context: PasswordContext = {}): string[] {
  const password = normalizePassword(rawPassword);
  const length = codePointLength(password);
  const problems: string[] = [];

  if (length < PASSWORD_MIN_LENGTH) {
    problems.push(`Use at least ${PASSWORD_MIN_LENGTH} characters.`);
  }
  if (length > PASSWORD_MAX_LENGTH) {
    problems.push(`Use at most ${PASSWORD_MAX_LENGTH} characters.`);
  }
  if (length === 0 || length > PASSWORD_MAX_LENGTH) return problems;

  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower) || isTrivialSequence(lower)) {
    problems.push("This password is too common or predictable. Choose something harder to guess.");
  }

  // Context-specific words: the site name and the user's own details.
  const contextWords = ["nexify"];
  const email = context.email?.trim().toLowerCase() ?? "";
  if (email) contextWords.push(email);
  const localPart = email.split("@")[0] ?? "";
  if (localPart.length >= 4) contextWords.push(localPart);
  const name = context.name?.toLowerCase().replace(/\s+/g, "") ?? "";
  if (name.length >= 4) contextWords.push(name);
  if (contextWords.some((word) => lower.includes(word))) {
    problems.push("Don't include your name, email address or the site name in your password.");
  }

  return problems;
}
