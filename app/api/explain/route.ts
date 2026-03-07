import { NextRequest, NextResponse } from "next/server";
import { askGemini } from "@/lib/gemini";

export async function POST(req: NextRequest) {
  try {
    const { code } = await req.json();

    if (!code || typeof code !== "string") {
      return NextResponse.json(
        { error: "Code is required" },
        { status: 400 }
      );
    }

    const prompt = `You are an expert coding tutor. Explain the following code step by step in a clear, beginner-friendly manner. Use markdown formatting. Break down each important line or block and explain what it does and why.

Code:
\`\`\`
${code}
\`\`\``;

    const explanation = await askGemini(prompt);

    return NextResponse.json({ explanation });
  } catch (error) {
    console.error("Explain API error:", error);
    return NextResponse.json(
      { error: "Failed to generate explanation" },
      { status: 500 }
    );
  }
}
