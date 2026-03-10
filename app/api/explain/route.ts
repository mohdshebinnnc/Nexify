import { createStreamingRoute } from "@/lib/stream-helpers";

export const POST = createStreamingRoute(
  "explain",
  (code, lang) =>
    `You are an expert coding tutor. The following code is written in **${lang}**. Explain it step by step in a clear, beginner-friendly manner. Use markdown formatting. Break down each important line or block and explain what it does and why. When showing any corrected or example code, make sure it is valid, compilable ${lang} code.

Code:
\`\`\`${lang}
${code}
\`\`\``,
  "explanation"
);
