import { NextResponse } from "next/server";
import { AIError } from "@/lib/ai/errors";
import { ValidationError } from "@/lib/validation";

/**
 * Client IP for rate limiting. On Vercel and most reverse proxies the first
 * x-forwarded-for entry is set by the platform. When the app is exposed
 * directly, clients can spoof this header, which is a documented limitation
 * of the in-memory limiter.
 */
export function getClientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "anonymous"
  );
}

/**
 * An error with a known HTTP status. `code` is a stable, machine-readable
 * value the browser can branch on (e.g. UNAUTHENTICATED → go to sign-in).
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly headers?: HeadersInit
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Responses that contain account data must never be cached by browsers or proxies. */
export const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export function jsonError(message: string, status: number, headers?: HeadersInit, code?: string) {
  return NextResponse.json(code ? { error: message, code } : { error: message }, { status, headers });
}

export function rateLimited(retryAfterSeconds: number) {
  return jsonError(
    `Too many requests. Please wait ${retryAfterSeconds}s and try again.`,
    429,
    { "Retry-After": String(retryAfterSeconds) }
  );
}

/**
 * Reject state-changing requests sent from another site (CSRF defence in
 * depth; session cookies are already SameSite=Lax). Browsers attach
 * Sec-Fetch-Site and Origin to cross-site requests; non-browser clients that
 * send neither are allowed, since they cannot carry a victim's cookies.
 */
export function assertSameOrigin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    throw new ApiError("Cross-site requests are not allowed.", 403, "CROSS_SITE");
  }
  const origin = req.headers.get("origin");
  if (!origin) return;
  const allowed = new Set(
    [req.headers.get("x-forwarded-host"), req.headers.get("host"), new URL(req.url).host]
      .filter((h): h is string => Boolean(h))
      .map((h) => h.split(",")[0].trim().toLowerCase())
  );
  let originHost = "";
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    // "null" or garbage: treated as cross-site below.
  }
  if (!allowed.has(originHost)) {
    throw new ApiError("Cross-site requests are not allowed.", 403, "CROSS_SITE");
  }
}

/** Parse a JSON body, turning malformed JSON into a 400 instead of a 500. */
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ValidationError("Request body must be valid JSON.");
  }
}

/** Map any thrown error to a safe JSON response. Unknown errors never leak details. */
export function errorResponse(error: unknown, context: string) {
  if (error instanceof ValidationError) {
    return jsonError(error.message, error.status);
  }
  if (error instanceof ApiError) {
    return jsonError(error.message, error.status, error.headers, error.code);
  }
  if (error instanceof AIError) {
    if (error.kind !== "aborted") {
      console.error(`[${context}] AI error (${error.kind}):`, error.message);
    }
    const headers = error.retryAfterSeconds
      ? { "Retry-After": String(error.retryAfterSeconds) }
      : undefined;
    return jsonError(error.message, error.status, headers);
  }
  console.error(`[${context}] Unexpected error:`, error);
  return jsonError(`Something went wrong while handling the ${context} request.`, 500);
}
