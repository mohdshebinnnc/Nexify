import crypto from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth/guards";
import { getSharedSnippet, saveSharedSnippet } from "@/lib/db";
import { assertSameOrigin, errorResponse, jsonError, rateLimited, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { isShareId, parseShareRequest } from "@/lib/validation";

/**
 * Create a public, read-only link to an analysis. Needs an account: links are
 * stored permanently, so anonymous visitors cannot create them.
 */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser("share:create");
    const rl = rateLimit(`share:${user.id}`, { limit: 10 });
    if (!rl.ok) return rateLimited(rl.retryAfterSeconds);

    const { mode, language, code, result } = parseShareRequest(await readJson(req));

    // 6 random bytes → 8 URL-safe characters (~2.8e14 possibilities).
    const id = crypto.randomBytes(6).toString("base64url");
    await saveSharedSnippet(id, mode, language, code, result, user.id);

    return NextResponse.json({ id, url: `/share/${id}` });
  } catch (error) {
    return errorResponse(error, "share");
  }
}

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!isShareId(id)) return jsonError("A valid share id is required.", 400);

    const snippet = await getSharedSnippet(id);
    if (!snippet) return jsonError("Snippet not found.", 404);
    return NextResponse.json({ snippet });
  } catch (error) {
    return errorResponse(error, "share fetch");
  }
}
