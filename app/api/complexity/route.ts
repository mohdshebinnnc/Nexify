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

    const prompt = `You are an expert algorithm analyst. Analyze the following code and provide:
1. **Time Complexity** — Big-O notation with explanation
2. **Space Complexity** — Big-O notation with explanation
3. **Optimization Suggestions** — If the code can be improved, explain how

Use markdown formatting. Be precise and educational.

Code:
\`\`\`
${code}
\`\`\``;

    const analysis = await askGemini(prompt);

    return NextResponse.json({ analysis });
  } catch (error) {
    console.error("Complexity API error:", error);
    return NextResponse.json(
      { error: "Failed to analyze complexity" },
      { status: 500 }
    );
  }
}
