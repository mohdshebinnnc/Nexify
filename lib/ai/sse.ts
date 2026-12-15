import { AIError } from "./errors";

/**
 * Incremental parser for the Server-Sent Events stream returned by
 * OpenAI-compatible Chat Completions APIs (xAI, Groq).
 *
 * Network chunks do not align with event boundaries, so partial lines are
 * buffered until their newline arrives. Each returned string is the payload of
 * one `data:` line (a JSON chunk, or the literal "[DONE]").
 */
export class SSEParser {
  private buffer = "";

  push(chunk: string): string[] {
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() ?? "";
    return lines.flatMap((line) => SSEParser.payloadOf(line));
  }

  /** Return any final unterminated line once the stream has ended. */
  flush(): string[] {
    const rest = this.buffer;
    this.buffer = "";
    return SSEParser.payloadOf(rest);
  }

  private static payloadOf(line: string): string[] {
    // Comments (": keep-alive") and event/id fields are ignored.
    if (!line.startsWith("data:")) return [];
    return [line.slice(5).trim()];
  }
}

export const DONE = "[DONE]";

/**
 * Extract the incremental answer text from one chunk payload.
 * - `choices[0].delta.content` carries the answer.
 * - xAI reasoning models also stream `delta.reasoning_content` (the model's
 *   private reasoning trace); it is deliberately ignored so learners see only
 *   the final answer.
 * - Some providers report mid-stream failures as `{"error": {...}}`.
 */
export function extractDeltaText(payload: string): string {
  let json: unknown;
  try {
    json = JSON.parse(payload);
  } catch {
    return ""; // tolerate keep-alives or malformed lines
  }
  const chunk = json as {
    error?: { message?: string } | string;
    choices?: { delta?: { content?: unknown } }[];
  };
  if (chunk.error) {
    const message = typeof chunk.error === "string" ? chunk.error : chunk.error.message;
    throw new AIError("upstream", `The AI provider reported an error mid-stream: ${message ?? "unknown error"}`);
  }
  const content = chunk.choices?.[0]?.delta?.content;
  return typeof content === "string" ? content : "";
}
