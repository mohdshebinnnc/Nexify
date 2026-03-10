import { createStreamingRoute } from "@/lib/stream-helpers";

export const POST = createStreamingRoute(
  "complexity",
  (code, lang) =>
    `You are an expert algorithm analyst. The following code is written in **${lang}**. Analyze it and provide:
1. **Time Complexity** — Big-O notation with explanation
2. **Space Complexity** — Big-O notation with explanation
3. **Optimization Suggestions** — If the code can be improved, provide an optimized version in valid, compilable ${lang} code

Use markdown formatting with \`\`\`${lang} code blocks. Be precise and educational.

Code:
\`\`\`${lang}
${code}
\`\`\``,
  "analysis"
);
