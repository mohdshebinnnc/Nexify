/**
 * Auth.js configuration: email + password accounts with JWT sessions.
 *
 * - Sign-up:  POST /api/account/register (creates the account), then sign-in.
 * - Sign-in:  the Credentials provider below (POST /api/auth/callback/credentials,
 *             CSRF-protected by Auth.js).
 * - Sign-out: POST /api/auth/signout. Auth.js clears the cookie and the
 *             signOut event below revokes the server-side session row.
 * - Guests:   no session at all; public features work without an account.
 *
 * See lib/auth/token.ts and lib/auth/sessions.ts for session lifetimes and
 * revocation, and lib/auth/roles.ts for what each role may do.
 */
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authenticateWithPassword, type AuthenticatedUser } from "@/lib/auth/credentials";
import { isRole, protectedPageFor } from "@/lib/auth/roles";
import { findActiveSession, revokeSession } from "@/lib/auth/sessions";
import { SESSION_MAX_AGE_SECONDS, refreshSessionToken, tokenForUser } from "@/lib/auth/token";
import { isUserId } from "@/lib/auth/validation";

if (process.env.NODE_ENV === "production" && (process.env.AUTH_SECRET?.length ?? 0) < 32) {
  console.warn("[auth] AUTH_SECRET is missing or shorter than 32 characters. Generate one with `npx auth secret`.");
}

const loadSession = (sessionId: string) => findActiveSession(sessionId, { touch: true });

/** Protected pages always re-check the session row, so a signed-out cookie is refused at once. */
function isProtectedPageRequest(request: Request | undefined) {
  if (!request) return false;
  try {
    return protectedPageFor(new URL(request.url).pathname) !== null;
  } catch {
    return false;
  }
}

// The config is built per request (Auth.js lazy initialisation) so the jwt
// callback knows which page is being requested.
export const { handlers, auth, signIn, signOut } = NextAuth((request) => ({
  providers: [
    Credentials({
      id: "credentials",
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: (credentials, request) => authenticateWithPassword(credentials, request),
    }),
  ],
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS },
  pages: { signIn: "/auth/signin", error: "/auth/signin" },
  callbacks: {
    async jwt({ token, user, trigger }) {
      // `user` is only present right after a successful sign-in.
      if (user) return tokenForUser(user as AuthenticatedUser);
      // Elsewhere the token is re-checked at most once a minute. A client-side
      // update() never changes claims; like protected pages, it forces a re-check.
      const force = trigger === "update" || isProtectedPageRequest(request);
      return refreshSessionToken(token, loadSession, { force });
    },
    session({ session, token }) {
      // Exposed to the browser via /api/auth/session: identity, role and the
      // session id (not a credential on its own; it lets the account page
      // mark "this device" and lets the server check revocation per request).
      session.sessionId = token.sid ?? "";
      session.user = {
        ...session.user,
        id: token.sub ?? "",
        email: token.email ?? "",
        name: token.name ?? null,
        role: isRole(token.role) ? token.role : "USER",
      };
      return session;
    },
  },
  events: {
    // Server-side logout: the session row is revoked, so a copy of the cookie
    // taken before sign-out no longer works.
    async signOut(message) {
      const sid = "token" in message ? message.token?.sid : undefined;
      if (isUserId(sid)) await revokeSession(sid);
    },
  },
  logger: {
    // Rejected sign-ins and bad cookies are caused by clients (typos, expired
    // or tampered cookies, stale forms); log them as one line, not a stack trace.
    error(error) {
      const { type, code } = error as { type?: string; code?: string };
      if (type === "CredentialsSignin") {
        console.warn(`[auth] sign-in rejected: ${code ?? "credentials"}`);
      } else if (type === "JWTSessionError" || type === "MissingCSRF") {
        console.warn(`[auth] request rejected: ${type}`);
      } else {
        console.error("[auth]", error);
      }
    },
  },
}));
