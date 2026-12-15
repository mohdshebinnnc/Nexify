import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth/guards";
import { revokeSession } from "@/lib/auth/sessions";
import { isUserId } from "@/lib/auth/validation";
import { NO_STORE, assertSameOrigin, errorResponse, jsonError } from "@/lib/http";

/** Sign out one of the user's own sessions (e.g. a lost phone). */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser("account:manage");
    const { id } = await ctx.params;
    // Scoped to the owner: another user's session id simply does not match.
    if (!isUserId(id) || !(await revokeSession(id, user.id))) {
      return jsonError("Session not found.", 404, undefined, "NOT_FOUND");
    }
    return NextResponse.json({ message: "Session signed out.", current: id === user.sessionId }, { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error, "session sign-out");
  }
}
