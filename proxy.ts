import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import type { NextAuthRequest } from "next-auth";
import { auth } from "@/lib/auth";
import { protectedPageFor } from "@/lib/auth/roles";

/**
 * Runs before every page (not API routes or static files):
 * - `auth()` validates the session cookie and re-issues it, which keeps the
 *   idle timeout rolling and stores the result of periodic revalidation.
 * - Protected pages always re-check the server-side session (see
 *   lib/auth/index.ts) and redirect visitors without a valid one to sign-in.
 *   Role checks (e.g. /admin) happen in the page and the API, against the
 *   database, so a stale token can never grant more than the user now has.
 */
const withAuth = auth((request: NextAuthRequest) => {
  const { pathname, search } = request.nextUrl;
  if (!protectedPageFor(pathname)) return NextResponse.next();
  if (request.auth?.user?.id) return NextResponse.next();

  const signInUrl = new URL("/auth/signin", request.nextUrl.origin);
  signInUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
  // A session cookie that no longer validates means it expired or was revoked.
  const hadSession = request.cookies.getAll().some((c) => c.name.includes("authjs.session-token"));
  if (hadSession) signInUrl.searchParams.set("error", "SessionExpired");
  return NextResponse.redirect(signInUrl);
});

// Auth.js is initialised per request (lazy config), so `auth(handler)` hands
// back the handler asynchronously; Next.js needs a plain function export.
export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const handler = await withAuth;
  return handler(request, event as never);
}

export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|favicon\\.ico|sw\\.js|manifest\\.json|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|js|css|map)$).*)",
  ],
};
