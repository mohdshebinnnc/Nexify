import { NextRequest, NextResponse } from "next/server";
import { askGemini } from "@/lib/gemini";
import { saveAnalysis } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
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

    const prompt = `You are an expert coding tutor. The following code is written in **${lang}**. Explain it step by step in a clear, beginner-friendly manner. Use markdown formatting. Break down each important line or block and explain what it does and why. When showing any corrected or example code, make sure it is valid, compilable ${lang} code.

Code:
\`\`\`${lang}
${code}
\`\`\``;

    const explanation = await askGemini(prompt);

    await saveAnalysis("explain", lang, code, explanation);

    return NextResponse.json({ explanation });
  } catch (error) {
    console.error("Explain API error:", error);
    const message =
      error instanceof Error && error.message.startsWith("RATE_LIMIT")
        ? "API quota exceeded. Please wait a minute and try again."
        : "Failed to generate explanation";
    const status =
      error instanceof Error && error.message.startsWith("RATE_LIMIT")
        ? 429
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
