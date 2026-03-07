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

    const prompt = `You are an expert code debugger. Analyze the following code for bugs, errors, and potential issues. For each issue found:
1. Describe the bug
2. Explain why it's a problem
3. Provide the corrected code

If no bugs are found, confirm the code looks correct and suggest any improvements. Use markdown formatting.

Code:
\`\`\`
${code}
\`\`\``;

    const analysis = await askGemini(prompt);

    return NextResponse.json({ analysis });
  } catch (error) {
    console.error("Debug API error:", error);
    return NextResponse.json(
      { error: "Failed to analyze code" },
      { status: 500 }
    );
  }
}
