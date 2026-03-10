import { createStreamingRoute } from "@/lib/stream-helpers";

export const POST = createStreamingRoute(
  "interview",
  (code, lang) =>
    `You are a senior software engineer conducting a technical interview. The candidate has submitted the following **${lang}** code. Ask 5 interview-style questions that test the candidate's understanding. For each question:
1. Ask the question
2. Provide a brief ideal answer — when including code in answers, ensure it is valid, compilable ${lang} code

Questions should cover: approach reasoning, optimization possibilities, edge cases, time/space complexity, and alternative solutions. Use markdown formatting with \`\`\`${lang} code blocks.

Code:
\`\`\`${lang}
${code}
\`\`\``,
  "questions"
);
