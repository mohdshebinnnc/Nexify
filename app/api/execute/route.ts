import { NextResponse, type NextRequest } from "next/server";
import { ExecutionError, runCode } from "@/lib/execution";
import { errorResponse, getClientIp, jsonError, rateLimited, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { parseExecuteRequest } from "@/lib/validation";

// Wandbox can take close to a minute to compile Go or Rust.
export const maxDuration = 60;

/** Compile and run code on Wandbox and return the real program output. */
export async function POST(req: NextRequest) {
  try {
    const rl = rateLimit(`exec:${getClientIp(req)}`, { limit: 10 });
    if (!rl.ok) return rateLimited(rl.retryAfterSeconds);

    const input = parseExecuteRequest(await readJson(req));
    const result = await runCode(input);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ExecutionError) {
      return jsonError(
        error.message,
        error.status,
        error.retryAfterSeconds ? { "Retry-After": String(error.retryAfterSeconds) } : undefined
      );
    }
    return errorResponse(error, "execute");
  }
}
