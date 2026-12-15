import type { ChatMessage } from "@/lib/ai/client";
import {
  MAX_CODE_LENGTH,
  MAX_STDIN_LENGTH,
  isLanguageId,
  isRunnableLanguage,
  type LanguageId,
  type RunnableLanguageId,
} from "@/lib/languages";
import { isAnalysisMode, type AnalysisMode } from "@/lib/modes";
import type { AnalysisInput, ExecutionContext } from "@/lib/prompts";

/** Thrown for invalid client input; routes turn it into an HTTP 400. */
export class ValidationError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export const MAX_FOLLOW_UP_LENGTH = 5_000;
export const MAX_CHAT_MESSAGES = 20;
export const MAX_ASSISTANT_MESSAGE_LENGTH = 40_000;
export const MAX_CONVERSATION_LENGTH = 80_000;
export const MAX_RESULT_LENGTH = 100_000;
const MAX_EXEC_FIELD_LENGTH = 20_000;

function asObject(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("Request body must be a JSON object.");
  }
  return body as Record<string, unknown>;
}

function requireCode(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new ValidationError("Please enter some code first.");
  }
  if (value.length > MAX_CODE_LENGTH) {
    throw new ValidationError(
      `Code is too long (${value.length.toLocaleString("en-US")} characters). The limit is ${MAX_CODE_LENGTH.toLocaleString("en-US")}.`
    );
  }
  return value;
}

function requireLanguage(value: unknown): LanguageId {
  if (!isLanguageId(value)) {
    throw new ValidationError("Unsupported or missing language.");
  }
  return value;
}

function optionalString(value: unknown, max: number): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new ValidationError("Invalid execution result.");
  return value.slice(0, max);
}

function parseExecution(value: unknown): ExecutionContext | undefined {
  if (value === undefined || value === null) return undefined;
  const obj = asObject(value);
  const exitCode = obj.exitCode;
  if (exitCode !== null && exitCode !== undefined && typeof exitCode !== "number") {
    throw new ValidationError("Invalid execution result.");
  }
  return {
    compiler: typeof obj.compiler === "string" ? obj.compiler.slice(0, 64) : undefined,
    exitCode: typeof exitCode === "number" ? exitCode : null,
    stdout: optionalString(obj.stdout, MAX_EXEC_FIELD_LENGTH),
    stderr: optionalString(obj.stderr, MAX_EXEC_FIELD_LENGTH),
    compileOutput: optionalString(obj.compileOutput, MAX_EXEC_FIELD_LENGTH),
  };
}

/** Body of POST /api/<mode>. */
export function parseAnalysisRequest(body: unknown, mode: AnalysisMode): AnalysisInput {
  const obj = asObject(body);
  const code = requireCode(obj.code);
  const language = requireLanguage(obj.language);
  if (mode === "convert" && !isRunnableLanguage(language)) {
    throw new ValidationError("Convert works with programming languages, not HTML or CSS.");
  }
  const execution = mode === "debug" ? parseExecution(obj.execution) : undefined;
  return { code, language, execution };
}

/** Body of POST /api/chat. */
export function parseChatRequest(body: unknown): {
  code: string;
  language: LanguageId;
  mode: AnalysisMode;
  messages: ChatMessage[];
} {
  const obj = asObject(body);
  const code = requireCode(obj.code);
  const language = requireLanguage(obj.language);
  const mode: AnalysisMode = isAnalysisMode(obj.mode) ? obj.mode : "explain";

  if (!Array.isArray(obj.messages) || obj.messages.length === 0) {
    throw new ValidationError("A question is required.");
  }
  if (obj.messages.length > MAX_CHAT_MESSAGES) {
    throw new ValidationError("This conversation is too long. Run a new analysis to start over.");
  }

  let total = 0;
  const messages: ChatMessage[] = obj.messages.map((raw) => {
    const m = asObject(raw);
    if ((m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") {
      throw new ValidationError("Invalid conversation message.");
    }
    const limit = m.role === "user" ? MAX_FOLLOW_UP_LENGTH : MAX_ASSISTANT_MESSAGE_LENGTH;
    if (m.content.length > limit) {
      throw new ValidationError(
        m.role === "user"
          ? `Questions are limited to ${MAX_FOLLOW_UP_LENGTH.toLocaleString("en-US")} characters.`
          : "Conversation message is too long."
      );
    }
    total += m.content.length;
    return { role: m.role, content: m.content };
  });

  if (total > MAX_CONVERSATION_LENGTH) {
    throw new ValidationError("This conversation is too long. Run a new analysis to start over.");
  }
  const last = messages[messages.length - 1];
  if (last.role !== "user" || !last.content.trim()) {
    throw new ValidationError("A question is required.");
  }
  return { code, language, mode, messages };
}

/** Body of POST /api/execute. */
export function parseExecuteRequest(body: unknown): {
  code: string;
  language: RunnableLanguageId;
  stdin: string;
} {
  const obj = asObject(body);
  const code = requireCode(obj.code);
  const language = obj.language;
  if (!isRunnableLanguage(language)) {
    throw new ValidationError(
      `Running ${typeof language === "string" ? language : "this language"} is not supported.`
    );
  }
  const stdin = obj.stdin ?? "";
  if (typeof stdin !== "string") throw new ValidationError("stdin must be text.");
  if (stdin.length > MAX_STDIN_LENGTH) {
    throw new ValidationError(`Input is limited to ${MAX_STDIN_LENGTH.toLocaleString("en-US")} characters.`);
  }
  return { code, language, stdin };
}

/** Body of POST /api/share. */
export function parseShareRequest(body: unknown): {
  mode: AnalysisMode;
  language: LanguageId;
  code: string;
  result: string;
} {
  const obj = asObject(body);
  if (!isAnalysisMode(obj.mode)) throw new ValidationError("Invalid analysis mode.");
  const language = requireLanguage(obj.language);
  const code = requireCode(obj.code);
  if (typeof obj.result !== "string" || !obj.result.trim()) {
    throw new ValidationError("There is no analysis to share yet.");
  }
  if (obj.result.length > MAX_RESULT_LENGTH) {
    throw new ValidationError("This analysis is too long to share.");
  }
  return { mode: obj.mode, language, code, result: obj.result };
}

/** Share ids are 8-char base64url strings (6 random bytes). */
export function isShareId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,12}$/.test(value);
}

/** History ids are positive integers. */
export function parseHistoryId(value: unknown): number {
  const id = typeof value === "string" ? Number(value) : value;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
    throw new ValidationError("A valid history id is required.");
  }
  return id;
}
