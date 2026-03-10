import { createStreamingRoute } from "@/lib/stream-helpers";

export const POST = createStreamingRoute(
  "improve",
  (code, lang) =>
    `You are an expert code reviewer specializing in **${lang}**. Review the following ${lang} code and suggest improvements. Focus on:

1. **Code Quality** — Better naming, readability, and structure
2. **Performance** — Faster algorithms, reduced memory usage
3. **Best Practices** — Idiomatic ${lang} patterns and conventions
4. **Cleaner Logic** — Simplifications, removing redundancy
5. **Improved Version** — Provide a fully rewritten, improved version of the code

The improved code must be valid, compilable ${lang} code ready to run in any standard ${lang} compiler/interpreter. Use markdown formatting with \`\`\`${lang} code blocks.

Code:
\`\`\`${lang}
${code}
\`\`\``,
  "suggestions"
);
