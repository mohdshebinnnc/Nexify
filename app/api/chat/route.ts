import type { NextRequest } from "next/server";
import { streamChatCompletion } from "@/lib/ai/client";
import { errorResponse, getClientIp, rateLimited, readJson } from "@/lib/http";
import { buildFollowUpMessages } from "@/lib/prompts";
import { rateLimit } from "@/lib/rate-limit";
import { AI_RATE_LIMIT, textStreamResponse } from "@/lib/stream-helpers";
import { parseChatRequest } from "@/lib/validation";

export const maxDuration = 60;

/**
 * Follow-up questions about an analysis. The browser sends the code and the
 * conversation so far; the server rebuilds the prompt (system prompt + code
 * context) so clients cannot replace the tutor instructions.
 */
export async function POST(req: NextRequest) {
  try {
    const rl = rateLimit(`ai:${getClientIp(req)}`, { limit: AI_RATE_LIMIT });
    if (!rl.ok) return rateLimited(rl.retryAfterSeconds);

    const { code, language, mode, messages } = parseChatRequest(await readJson(req));
    const completion = await streamChatCompletion(
      buildFollowUpMessages(mode, code, language, messages),
      { signal: req.signal }
    );
    return textStreamResponse(completion);
  } catch (error) {
    return errorResponse(error, "chat");
  }
}
