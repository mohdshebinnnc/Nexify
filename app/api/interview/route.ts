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

    const prompt = `You are a senior software engineer conducting a technical interview. The candidate has submitted the following **${lang}** code. Ask 5 interview-style questions that test the candidate's understanding. For each question:
1. Ask the question
2. Provide a brief ideal answer — when including code in answers, ensure it is valid, compilable ${lang} code

Questions should cover: approach reasoning, optimization possibilities, edge cases, time/space complexity, and alternative solutions. Use markdown formatting with \`\`\`${lang} code blocks.

Code:
\`\`\`${lang}
${code}
\`\`\``;

    const questions = await askGemini(prompt);

    await saveAnalysis("interview", lang, code, questions);

    return NextResponse.json({ questions });
  } catch (error) {
    console.error("Interview API error:", error);
    const message =
      error instanceof Error && error.message.startsWith("RATE_LIMIT")
        ? "API quota exceeded. Please wait a minute and try again."
        : "Failed to generate interview questions";
    const status =
      error instanceof Error && error.message.startsWith("RATE_LIMIT")
        ? 429
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
