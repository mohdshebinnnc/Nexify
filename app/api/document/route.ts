import { createStreamingRoute } from "@/lib/stream-helpers";

export const POST = createStreamingRoute(
  "document",
  (code, lang) =>
    `You are an expert technical writer and ${lang} developer. The following code is written in **${lang}**. Generate comprehensive documentation for it:

1. **Overview** — Brief summary of what the code does
2. **Documented Code** — Rewrite the full code with proper documentation comments (JSDoc for JS/TS, docstrings for Python, Javadoc for Java, Doxygen for C/C++, doc comments for Rust/Go)
3. **API Reference** — For each function/class/method: parameters, return values, types, exceptions/errors
4. **Usage Examples** — Show how to use the documented code
5. **README section** — A markdown README-style description

All code must be valid, compilable ${lang} code. Use markdown formatting with \`\`\`${lang} code blocks.

Code:
\`\`\`${lang}
${code}
\`\`\``,
  "documentation"
);
