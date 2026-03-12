import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

const MODELS = ["gemini-2.5-flash", "gemini-2.0-flash-lite", "gemini-2.0-flash"];

function isRetryableError(error: unknown): boolean {
  const errMsg = error instanceof Error ? error.message : String(error);
  return (
    errMsg.includes("429") ||
    errMsg.includes("quota") ||
    errMsg.includes("404") ||
    errMsg.includes("not found")
  );
}

function makeRateLimitError(lastError: unknown): Error {
  const errMsg =
    lastError instanceof Error ? lastError.message : String(lastError);
  if (errMsg.includes("429") || errMsg.includes("quota")) {
    return new Error(
      "RATE_LIMIT: Gemini API quota exceeded for all available models. Please wait a minute and try again, or upgrade your API plan at https://ai.google.dev."
    );
  }
  return lastError instanceof Error ? lastError : new Error(String(lastError));
}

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
      if (isRetryableError(error)) {
        console.warn(`Model ${modelName} unavailable, trying next...`);
        continue;
      }
      throw error;
    }
  }

  throw makeRateLimitError(lastError);
}

export async function streamGemini(prompt: string): Promise<ReadableStream<Uint8Array>> {
  let lastError: unknown;
  const encoder = new TextEncoder();

  for (const modelName of MODELS) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContentStream(prompt);

      return new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of result.stream) {
              const text = chunk.text();
              if (text) {
                controller.enqueue(encoder.encode(text));
              }
            }
            controller.close();
          } catch (err) {
            controller.error(err);
          }
        },
      });
    } catch (error: unknown) {
      lastError = error;
      if (isRetryableError(error)) {
        console.warn(`Model ${modelName} unavailable, trying next...`);
        continue;
      }
      throw error;
    }
  }

  throw makeRateLimitError(lastError);
}

export interface ChatMessage {
  role: "user" | "model";
  parts: { text: string }[];
}

export async function streamGeminiChat(
  history: ChatMessage[],
  message: string
): Promise<ReadableStream<Uint8Array>> {
  let lastError: unknown;
  const encoder = new TextEncoder();

  for (const modelName of MODELS) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const chat = model.startChat({ history });
      const result = await chat.sendMessageStream(message);

      return new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of result.stream) {
              const text = chunk.text();
              if (text) {
                controller.enqueue(encoder.encode(text));
              }
            }
            controller.close();
          } catch (err) {
            controller.error(err);
          }
        },
      });
    } catch (error: unknown) {
      lastError = error;
      if (isRetryableError(error)) {
        console.warn(`Chat model ${modelName} unavailable, trying next...`);
        continue;
      }
      throw error;
    }
  }

  throw makeRateLimitError(lastError);
}
