import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

const MODELS = ["gemini-2.5-flash", "gemini-2.0-flash-lite", "gemini-2.0-flash"];

export async function askGemini(prompt: string): Promise<string> {
  let lastError: unknown;

  for (const modelName of MODELS) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent(prompt);
      const response = result.response;
      return response.text();
    } catch (error: unknown) {
      lastError = error;
      const errMsg =
        error instanceof Error ? error.message : String(error);

      // If it's a rate limit or not-found error, try the next model
      if (
        errMsg.includes("429") ||
        errMsg.includes("quota") ||
        errMsg.includes("404") ||
        errMsg.includes("not found")
      ) {
        console.warn(`Model ${modelName} unavailable, trying next...`);
        continue;
      }

      // For other errors, throw immediately
      throw error;
    }
  }

  // All models exhausted — throw a descriptive error
  const errMsg =
    lastError instanceof Error ? lastError.message : String(lastError);

  if (errMsg.includes("429") || errMsg.includes("quota")) {
    throw new Error(
      "RATE_LIMIT: Gemini API quota exceeded for all available models. Please wait a minute and try again, or upgrade your API plan at https://ai.google.dev."
    );
  }

  throw lastError;
}
