import { createStreamingRoute } from "@/lib/stream-helpers";

export const POST = createStreamingRoute(
  "convert",
  (code, lang) => {
    // Extract target language from the code's first line comment if present, default to python
    return `You are an expert polyglot programmer. The following code is written in **${lang}**. Convert it to **all major languages** (Python, JavaScript, TypeScript, Java, C++, Go, Rust — skip the original language). For each conversion:

1. Show the language name as a heading
2. Provide the complete, valid, compilable code
3. Add brief notes on key differences

Use markdown formatting with proper \`\`\` code blocks for each language.

Code:
\`\`\`${lang}
${code}
\`\`\``;
  },
  "conversion"
);
