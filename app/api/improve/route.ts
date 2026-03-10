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

    const prompt = `You are an expert code reviewer specializing in **${lang}**. Review the following ${lang} code and suggest improvements. Focus on:

1. **Code Quality** — Better naming, readability, and structure
2. **Performance** — Faster algorithms, reduced memory usage
3. **Best Practices** — Idiomatic ${lang} patterns and conventions
4. **Cleaner Logic** — Simplifications, removing redundancy
5. **Improved Version** — Provide a fully rewritten, improved version of the code

The improved code must be valid, compilable ${lang} code ready to run in any standard ${lang} compiler/interpreter. Use markdown formatting with \`\`\`${lang} code blocks.

Code:
\`\`\`${lang}
${code}
\`\`\``;

    const suggestions = await askGemini(prompt);

    await saveAnalysis("improve", lang, code, suggestions);

    return NextResponse.json({ suggestions });
  } catch (error) {
    console.error("Improve API error:", error);
    const message =
      error instanceof Error && error.message.startsWith("RATE_LIMIT")
        ? "API quota exceeded. Please wait a minute and try again."
        : "Failed to generate suggestions";
    const status =
      error instanceof Error && error.message.startsWith("RATE_LIMIT")
        ? 429
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
