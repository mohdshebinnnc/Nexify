import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Never call real AI providers or databases from unit tests.
    env: { XAI_API_KEY: "", GROQ_API_KEY: "", AI_PROVIDER: "" },
  },
});
