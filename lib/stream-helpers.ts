import { NextRequest, NextResponse } from "next/server";
import { streamGemini } from "@/lib/gemini";
import { saveAnalysis } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { auth } from "@/lib/auth";

export function createStreamingRoute(
  mode: string,
  buildPrompt: (code: string, lang: string) => string,
  responseKey: string
) {
  return async function POST(req: NextRequest) {
    try {
      const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
      const rl = rateLimit(ip);
      if (!rl.ok) {
        return NextResponse.json(
          { error: "Too many requests. Please wait a minute and try again." },
          { status: 429, headers: { "Retry-After": "60" } }
        );
      }

      const { code, language } = await req.json();

      if (!code || typeof code !== "string") {
        return NextResponse.json(
          { error: "Code is required" },
          { status: 400 }
        );
      }

      if (code.length > 15000) {
        return NextResponse.json(
          { error: "Code is too long. Please limit to 15,000 characters." },
          { status: 400 }
        );
      }

      const lang = language || "unknown";
      const prompt = buildPrompt(code, lang);

      // Get user ID from session
      const session = await auth();
      const userId = session?.user?.id;

      const stream = await streamGemini(prompt);

      // Tee the stream: one for the response, one to collect full text for DB save
      const [responseStream, collectStream] = stream.tee();

      // Save to DB in background (don't block the response)
      const decoder = new TextDecoder();
      (async () => {
        let fullText = "";
        const reader = collectStream.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            fullText += decoder.decode(value, { stream: true });
          }
          await saveAnalysis(mode, lang, code, fullText, userId);
        } catch (err) {
          console.error(`Failed to save ${mode} analysis:`, err);
        }
      })();

      return new Response(responseStream, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Transfer-Encoding": "chunked",
          "Cache-Control": "no-cache",
        },
      });
    } catch (error) {
      console.error(`${mode} API error:`, error);
      const message =
        error instanceof Error && error.message.startsWith("RATE_LIMIT")
          ? "API quota exceeded. Please wait a minute and try again."
          : `Failed to generate ${responseKey}`;
      const status =
        error instanceof Error && error.message.startsWith("RATE_LIMIT")
          ? 429
          : 500;
      return NextResponse.json({ error: message }, { status });
    }
  };
}
