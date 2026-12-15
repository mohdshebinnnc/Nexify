import { NextResponse, type NextRequest } from "next/server";
import { registerUser } from "@/lib/auth/accounts";
import { parseRegisterRequest } from "@/lib/auth/validation";
import { NO_STORE, assertSameOrigin, errorResponse, getClientIp, rateLimited, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

/** Sign-ups per client IP per hour. */
const REGISTER_LIMIT = 10;

/**
 * Create an account. The browser signs in through Auth.js right after, so this
 * route never issues a session itself.
 */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const rl = rateLimit(`register:${getClientIp(req)}`, { limit: REGISTER_LIMIT, windowMs: 60 * 60_000 });
    if (!rl.ok) return rateLimited(rl.retryAfterSeconds);

    const user = await registerUser(parseRegisterRequest(await readJson(req)));
    return NextResponse.json({ user }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return errorResponse(error, "sign-up");
  }
}
