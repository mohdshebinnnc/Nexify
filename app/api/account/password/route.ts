import { NextResponse, type NextRequest } from "next/server";
import { changePassword } from "@/lib/auth/accounts";
import { requireUser } from "@/lib/auth/guards";
import { parseChangePasswordRequest } from "@/lib/auth/validation";
import { NO_STORE, assertSameOrigin, errorResponse, rateLimited, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Change the signed-in user's password. Every other session is signed out;
 * this one stays signed in.
 */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser("account:manage");
    // Limits guessing of the current password from a stolen session.
    const rl = rateLimit(`password:${user.id}`, { limit: 5, windowMs: 15 * 60_000 });
    if (!rl.ok) return rateLimited(rl.retryAfterSeconds);

    const { currentPassword, newPassword } = parseChangePasswordRequest(await readJson(req), user);
    const signedOut = await changePassword(user.id, user.sessionId, currentPassword, newPassword);
    return NextResponse.json(
      { message: "Password changed. You've been signed out on your other devices.", signedOutSessions: signedOut },
      { headers: NO_STORE }
    );
  } catch (error) {
    return errorResponse(error, "password change");
  }
}
