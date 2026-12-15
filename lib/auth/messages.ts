/**
 * User-facing text for authentication outcomes. Client-safe.
 */

/** How long an account stays locked after too many failed sign-ins. */
export const LOCKOUT_MINUTES = 15;

/** `code` values from lib/auth/credentials.ts (sent as ?code=...). */
const CODE_MESSAGES: Record<string, string> = {
  invalid_credentials: "Incorrect email or password.",
  locked: `Too many failed attempts. For your security, this account is locked for ${LOCKOUT_MINUTES} minutes.`,
  rate_limited: "Too many sign-in attempts. Please wait a few minutes and try again.",
  unavailable: "Sign-in is temporarily unavailable. Please try again shortly.",
};

/** `error` values from Auth.js and from our proxy (sent as ?error=...). */
const ERROR_MESSAGES: Record<string, string> = {
  SessionExpired: "Your session has expired. Please sign in again.",
  SessionRequired: "Please sign in to continue.",
  CredentialsSignin: "Incorrect email or password.",
  MissingCSRF: "The sign-in form expired. Please try again.",
  Configuration: "Sign-in is temporarily unavailable. Please try again shortly.",
  AccessDenied: "Access denied.",
};

const NOTICE_MESSAGES: Record<string, string> = {
  "password-changed": "Your password was changed and you were signed out everywhere. Sign in with your new password.",
  "signed-out-everywhere": "You've been signed out on all devices.",
};

export function signInErrorMessage(error?: string | null, code?: string | null): string | null {
  if (code && CODE_MESSAGES[code]) return CODE_MESSAGES[code];
  if (!error) return null;
  return ERROR_MESSAGES[error] ?? "Sign-in failed. Please try again.";
}

export function signInNotice(notice?: string | null): string | null {
  return (notice && NOTICE_MESSAGES[notice]) || null;
}
