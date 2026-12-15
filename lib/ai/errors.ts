/**
 * Typed AI errors. Every failure path in the AI client is normalised into an
 * AIError so routes can map it to an HTTP status and a user-safe message
 * without string-matching provider error text.
 */
export type AIErrorKind =
  | "not_configured"
  | "auth"
  | "rate_limit"
  | "model_not_found"
  | "bad_request"
  | "timeout"
  | "upstream"
  | "network"
  | "aborted";

const STATUS_BY_KIND: Record<AIErrorKind, number> = {
  not_configured: 503,
  auth: 502,
  rate_limit: 429,
  model_not_found: 502,
  bad_request: 502,
  timeout: 504,
  upstream: 502,
  network: 502,
  aborted: 499,
};

export class AIError extends Error {
  readonly kind: AIErrorKind;
  /** HTTP status Nexify should return to its own client. */
  readonly status: number;
  /** Seconds the client should wait before retrying (rate limits). */
  readonly retryAfterSeconds?: number;
  /** Provider HTTP status, when the error came from an HTTP response. */
  readonly upstreamStatus?: number;

  constructor(
    kind: AIErrorKind,
    message: string,
    opts: { retryAfterSeconds?: number; upstreamStatus?: number; cause?: unknown } = {}
  ) {
    super(message, { cause: opts.cause });
    this.name = "AIError";
    this.kind = kind;
    this.status = STATUS_BY_KIND[kind];
    this.retryAfterSeconds = opts.retryAfterSeconds;
    this.upstreamStatus = opts.upstreamStatus;
  }
}

/** Parse a Retry-After header (seconds or HTTP date) into whole seconds. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (!Number.isNaN(date)) return Math.max(0, Math.ceil((date - now) / 1000));
  return undefined;
}

/** Best-effort extraction of `error.message` from an OpenAI-style error body. */
export function extractProviderMessage(body: string): string {
  try {
    const parsed = JSON.parse(body);
    const msg = parsed?.error?.message ?? parsed?.error ?? parsed?.message;
    if (typeof msg === "string") return msg.slice(0, 300);
  } catch {
    // not JSON
  }
  return body.slice(0, 300);
}

/**
 * Map a non-2xx provider response to an AIError with a user-facing message.
 * Provider details are logged server-side by the caller, not sent to the browser.
 */
export function errorFromResponse(
  status: number,
  body: string,
  headers: Headers,
  ctx: { keyEnv: string; modelEnv: string; model: string; providerLabel: string }
): AIError {
  const providerMessage = extractProviderMessage(body);
  const lower = providerMessage.toLowerCase();
  const opts = { upstreamStatus: status };

  if (status === 401 || status === 403 || lower.includes("incorrect api key") || lower.includes("invalid api key")) {
    return new AIError(
      "auth",
      `The ${ctx.providerLabel} API rejected the server's API key. Check ${ctx.keyEnv}.`,
      opts
    );
  }
  if (status === 429) {
    const retryAfterSeconds = parseRetryAfter(headers.get("retry-after")) ?? 30;
    return new AIError(
      "rate_limit",
      `The ${ctx.providerLabel} rate limit was reached. Please wait about ${retryAfterSeconds}s and try again.`,
      { ...opts, retryAfterSeconds }
    );
  }
  if (status === 404 || (lower.includes("model") && (lower.includes("not found") || lower.includes("does not exist")))) {
    return new AIError(
      "model_not_found",
      `The configured model "${ctx.model}" is not available. Check ${ctx.modelEnv}.`,
      opts
    );
  }
  if (status === 400 || status === 422) {
    return new AIError("bad_request", `The AI provider rejected the request: ${providerMessage}`, opts);
  }
  if (status === 408 || status === 504) {
    return new AIError("timeout", "The AI provider timed out. Please try again.", opts);
  }
  return new AIError(
    "upstream",
    `The AI provider returned an error (HTTP ${status}). Please try again shortly.`,
    opts
  );
}

/** Normalise anything thrown during fetch/stream into an AIError. */
export function toAIError(err: unknown, signal?: AbortSignal): AIError {
  if (err instanceof AIError) return err;
  if (signal?.aborted && signal.reason instanceof AIError) return signal.reason;
  const name = err instanceof Error ? err.name : "";
  if (name === "TimeoutError") {
    return new AIError("timeout", "The AI provider took too long to respond. Please try again.", { cause: err });
  }
  if (name === "AbortError") {
    return new AIError("aborted", "The request was cancelled.", { cause: err });
  }
  return new AIError("network", "Could not reach the AI provider. Please try again.", { cause: err });
}
