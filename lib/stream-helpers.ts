import { after, type NextRequest } from "next/server";
import { streamChatCompletion, type CompletionStream } from "@/lib/ai/client";
import { toAIError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/guards";
import { saveAnalysis } from "@/lib/db";
import { errorResponse, getClientIp, rateLimited, readJson } from "@/lib/http";
import type { AnalysisMode } from "@/lib/modes";
import { buildAnalysisMessages } from "@/lib/prompts";
import { rateLimit } from "@/lib/rate-limit";
import { parseAnalysisRequest } from "@/lib/validation";

/** Requests per minute per client IP across all AI endpoints. */
export const AI_RATE_LIMIT = 15;

/**
 * Turn a completion into a streamed text/plain response.
 *
 * - Each answer delta is written as UTF-8 text as soon as it arrives.
 * - If the provider fails mid-stream, a visible Markdown notice is appended
 *   (the partial answer stays on screen) and the stream closes cleanly.
 * - `onComplete` runs only for fully successful answers, after the response
 *   has finished, via Next's `after()` so serverless platforms keep the
 *   function alive for the database write.
 */
export function textStreamResponse(
  completion: CompletionStream,
  opts: {
    onComplete?: (fullText: string) => Promise<void>;
    schedule?: (task: () => Promise<void>) => void;
  } = {}
): Response {
  const encoder = new TextEncoder();
  let fullText = "";
  let settle!: (text: string | null) => void;
  const finished = new Promise<string | null>((resolve) => (settle = resolve));

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await completion.deltas.next();
        if (done) {
          controller.close();
          settle(fullText);
          return;
        }
        fullText += value;
        controller.enqueue(encoder.encode(value));
      } catch (err) {
        const error = toAIError(err);
        console.error(`[ai] stream interrupted (${error.kind}):`, error.message);
        controller.enqueue(
          encoder.encode(`\n\n> **⚠️ The AI response was interrupted.** ${error.message}\n`)
        );
        controller.close();
        settle(null);
      }
    },
    async cancel() {
      // Browser disconnected or navigated away: stop generating tokens upstream.
      settle(null);
      await completion.deltas.return(undefined);
    },
  });

  if (opts.onComplete) {
    const onComplete = opts.onComplete;
    const schedule = opts.schedule ?? ((task: () => Promise<void>) => after(task));
    schedule(async () => {
      const text = await finished;
      if (text && text.trim()) {
        await onComplete(text);
      }
    });
  }

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Content-Type-Options": "nosniff",
      "X-Accel-Buffering": "no",
      "X-Nexify-Provider": completion.provider,
      "X-Nexify-Model": completion.model,
    },
  });
}

/**
 * Factory for the analysis endpoints (POST /api/explain, /api/debug, ...).
 * Pipeline: rate limit → validate → build tutor prompt → open provider stream
 * → stream to browser → persist the finished analysis to history.
 */
export function createStreamingRoute(mode: AnalysisMode) {
  return async function POST(req: NextRequest) {
    try {
      const rl = rateLimit(`ai:${getClientIp(req)}`, { limit: AI_RATE_LIMIT });
      if (!rl.ok) return rateLimited(rl.retryAfterSeconds);

      const input = parseAnalysisRequest(await readJson(req), mode);

      // History is attributed to the signed-in user; guests are still answered
      // but nothing is saved (they have no account to list it under). A failed
      // session lookup (e.g. database down) is treated as a guest.
      const user = await getSessionUser().catch(() => null);
      const userId = user?.id;

      const completion = await streamChatCompletion(buildAnalysisMessages(mode, input), {
        signal: req.signal,
      });

      return textStreamResponse(completion, {
        onComplete: userId
          ? (text) => saveAnalysis(mode, input.language, input.code, text, userId)
          : undefined,
      });
    } catch (error) {
      return errorResponse(error, `${mode} analysis`);
    }
  };
}
