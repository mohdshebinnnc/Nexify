import { createStreamingRoute } from "@/lib/stream-helpers";

export const POST = createStreamingRoute(
  "refactor",
  (code, lang) =>
    `You are a senior software architect specializing in **${lang}**. Analyze and refactor the following code with focus on:

1. **Code Smells** — Identify any code smells (long methods, duplicated logic, god functions, etc.)
2. **Design Patterns** — Suggest applicable design patterns
3. **SOLID Principles** — Apply relevant SOLID principles
4. **Separation of Concerns** — Break down into well-structured modules/functions
5. **Refactored Code** — Provide a fully refactored version with clear structure

Explain your reasoning for each refactoring decision. The refactored code must be valid, compilable ${lang} code. Use markdown formatting with \`\`\`${lang} code blocks.

Code:
\`\`\`${lang}
${code}
\`\`\``,
  "refactoring"
);
