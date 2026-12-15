import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth/guards";
import { deleteHistoryItem, getHistory } from "@/lib/db";
import { NO_STORE, assertSameOrigin, errorResponse, jsonError, readJson } from "@/lib/http";
import { parseHistoryId } from "@/lib/validation";

/** The signed-in user's analysis history. */
export async function GET() {
  try {
    const user = await requireUser("history:read");
    const history = await getHistory(user.id);
    return NextResponse.json({ history }, { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error, "history");
  }
}

/** Delete one of the signed-in user's own history entries. */
export async function DELETE(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser("history:delete");
    const { id } = (await readJson(req)) as { id?: unknown };
    // Scoped by owner: another user's id simply does not match (404, not 403).
    const deleted = await deleteHistoryItem(parseHistoryId(id), user.id);
    if (!deleted) return jsonError("History entry not found.", 404);
    return NextResponse.json({ message: "Deleted" });
  } catch (error) {
    return errorResponse(error, "history delete");
  }
}
