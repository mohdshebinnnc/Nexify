/**
 * Browser helpers for talking to Nexify's API routes.
 */

/** Read an error message from a failed response, even if the body is not JSON. */
export async function readErrorMessage(res: Response): Promise<string> {
  const retryAfter = res.headers.get("retry-after");
  let message = "";
  try {
    const data = await res.json();
    if (data && typeof data.error === "string") message = data.error;
  } catch {
    // e.g. an HTML error page from a proxy or a platform timeout
  }
  if (!message) {
    message =
      res.status === 429
        ? "Too many requests. Please wait a moment and try again."
        : res.status === 504
          ? "The server took too long to respond. Please try again."
          : `Request failed (HTTP ${res.status}). Please try again.`;
  }
  if (res.status === 429 && retryAfter && !message.includes("wait")) {
    message += ` Try again in ${retryAfter}s.`;
  }
  return message;
}

/**
 * Stream a text/plain response body, calling onText with the accumulated text
 * after each chunk. Resolves with the full text.
 */
export async function readTextStream(res: Response, onText: (text: string) => void): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) {
    const text = await res.text();
    onText(text);
    return text;
  }
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
    onText(text);
  }
  text += decoder.decode();
  onText(text);
  return text;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * After a 401 from the API (session expired or revoked), send the browser to
 * sign-in and bring it back to the current page afterwards.
 */
export function redirectToSignIn(reason: "SessionExpired" | null = "SessionExpired") {
  const params = new URLSearchParams({ callbackUrl: `${window.location.pathname}${window.location.search}` });
  if (reason) params.set("error", reason);
  window.location.assign(`/auth/signin?${params}`);
}
