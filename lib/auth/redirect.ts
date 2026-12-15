/**
 * Post-sign-in destinations. Only same-site paths are allowed, which prevents
 * open redirects such as ?callbackUrl=https://evil.example or //evil.example.
 */
const BASE = "http://nexify.invalid";

export function safeCallbackUrl(value: string | string[] | undefined | null, fallback = "/"): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || raw.length > 2048) return fallback;

  // Auth.js may hand back an absolute URL for this site; keep only its path.
  let path = raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      path = `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return fallback;
    }
  }
  if (!path.startsWith("/")) return fallback;

  try {
    // Resolving against a fixed origin catches "//host" and "/\host", which
    // browsers treat as links to another site.
    const url = new URL(path, BASE);
    if (url.origin !== BASE) return fallback;
    // Never bounce back into the auth pages (loops) or onto raw API routes.
    if (url.pathname.startsWith("/auth/") || url.pathname.startsWith("/api/")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
