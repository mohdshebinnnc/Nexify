import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth/guards";
import { listActiveSessions, revokeUserSessions } from "@/lib/auth/sessions";
import { NO_STORE, assertSameOrigin, errorResponse } from "@/lib/http";

/** The signed-in user's active sessions (devices), most recently used first. */
export async function GET() {
  try {
    const user = await requireUser("account:manage");
    const sessions = await listActiveSessions(user.id);
    return NextResponse.json(
      { sessions: sessions.map((s) => ({ ...s, current: s.id === user.sessionId })) },
      { headers: NO_STORE }
    );
  } catch (error) {
    return errorResponse(error, "session list");
  }
}

/** Sign out of every other device. This device stays signed in. */
export async function DELETE(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser("account:manage");
    const count = await revokeUserSessions(user.id, { except: user.sessionId });
    return NextResponse.json({ message: "Signed out of all other devices.", signedOutSessions: count }, { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error, "sign-out-everywhere");
  }
}
