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

    const prompt = `You are an expert algorithm analyst. The following code is written in **${lang}**. Analyze it and provide:
1. **Time Complexity** — Big-O notation with explanation
2. **Space Complexity** — Big-O notation with explanation
3. **Optimization Suggestions** — If the code can be improved, provide an optimized version in valid, compilable ${lang} code

Use markdown formatting with \`\`\`${lang} code blocks. Be precise and educational.

Code:
\`\`\`${lang}
${code}
\`\`\``;

    const analysis = await askGemini(prompt);

    await saveAnalysis("complexity", lang, code, analysis);

    return NextResponse.json({ analysis });
  } catch (error) {
    console.error("Complexity API error:", error);
    const message =
      error instanceof Error && error.message.startsWith("RATE_LIMIT")
        ? "API quota exceeded. Please wait a minute and try again."
        : "Failed to analyze complexity";
    const status =
      error instanceof Error && error.message.startsWith("RATE_LIMIT")
        ? 429
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
