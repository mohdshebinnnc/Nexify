import { createStreamingRoute } from "@/lib/stream-helpers";

export const POST = createStreamingRoute(
  "testgen",
  (code, lang) =>
    `You are an expert software testing engineer. The following code is written in **${lang}**. Generate comprehensive unit tests for it. Include:

1. **Test Framework** — Use the most popular testing framework for ${lang} (e.g., Jest for JS/TS, pytest for Python, JUnit for Java, Google Test for C++)
2. **Test Cases** — Cover normal cases, edge cases, boundary values, and error handling
3. **Setup/Teardown** — Include any necessary setup if applicable
4. **Assertions** — Use clear, descriptive assertions
5. **Test Names** — Use descriptive test names that explain what's being tested

All test code must be valid, runnable ${lang} code. Use markdown formatting with \`\`\`${lang} code blocks.

Code:
\`\`\`${lang}
${code}
\`\`\``,
  "tests"
);
