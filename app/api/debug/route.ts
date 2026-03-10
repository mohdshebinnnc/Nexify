import { createStreamingRoute } from "@/lib/stream-helpers";

export const POST = createStreamingRoute(
  "debug",
  (code, lang) =>
    `You are an expert code debugger specializing in **${lang}**. Analyze the following ${lang} code for bugs, errors, and potential issues. For each issue found:
1. Describe the bug
2. Explain why it's a problem
3. Provide the corrected code that is valid, compilable ${lang} code — ready to run in any standard ${lang} compiler/interpreter

If no bugs are found, confirm the code looks correct and suggest any improvements. Always use proper ${lang} syntax. Use markdown formatting with \`\`\`${lang} code blocks.

Code:
\`\`\`${lang}
${code}
\`\`\``,
  "analysis"
);
