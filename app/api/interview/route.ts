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

    const prompt = `You are a senior software engineer conducting a technical interview. Based on the following code, ask 5 interview-style questions that test the candidate's understanding. For each question:
1. Ask the question
2. Provide a brief ideal answer

Questions should cover: approach reasoning, optimization possibilities, edge cases, time/space complexity, and alternative solutions. Use markdown formatting.

Code:
\`\`\`
${code}
\`\`\``;

    const questions = await askGemini(prompt);

    return NextResponse.json({ questions });
  } catch (error) {
    console.error("Interview API error:", error);
    return NextResponse.json(
      { error: "Failed to generate interview questions" },
      { status: 500 }
    );
  }
}
