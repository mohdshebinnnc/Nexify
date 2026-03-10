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

    const prompt = `You are an expert code debugger specializing in **${lang}**. Analyze the following ${lang} code for bugs, errors, and potential issues. For each issue found:
1. Describe the bug
2. Explain why it's a problem
3. Provide the corrected code that is valid, compilable ${lang} code — ready to run in any standard ${lang} compiler/interpreter

If no bugs are found, confirm the code looks correct and suggest any improvements. Always use proper ${lang} syntax. Use markdown formatting with \`\`\`${lang} code blocks.

Code:
\`\`\`${lang}
${code}
\`\`\``;

    const analysis = await askGemini(prompt);

    await saveAnalysis("debug", lang, code, analysis);

    return NextResponse.json({ analysis });
  } catch (error) {
    console.error("Debug API error:", error);
    const message =
      error instanceof Error && error.message.startsWith("RATE_LIMIT")
        ? "API quota exceeded. Please wait a minute and try again."
        : "Failed to analyze code";
    const status =
      error instanceof Error && error.message.startsWith("RATE_LIMIT")
        ? 429
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
