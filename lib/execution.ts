import type { RunnableLanguageId } from "@/lib/languages";

/**
 * Real code execution via the public Wandbox API (https://wandbox.org).
 * Code runs in Wandbox's sandbox, not on Nexify's server.
 *
 * Wandbox periodically retires old compiler versions, which previously broke
 * Python and Go when versions were hard-coded. Compilers are now resolved
 * from Wandbox's live compiler list (cached), with known-good fallbacks.
 */
const WANDBOX = "https://wandbox.org/api";
const LIST_TTL_MS = 6 * 60 * 60 * 1000;
const LIST_FAILURE_TTL_MS = 5 * 60 * 1000;
/**
 * Wandbox can take 40-60s+ to compile Go/Rust under load. 55s keeps the
 * request inside a 60s serverless limit; self-hosted deployments can raise it.
 */
export const EXECUTION_TIMEOUT_MS =
  Number.parseInt(process.env.EXECUTION_TIMEOUT_MS ?? "", 10) > 0
    ? Number.parseInt(process.env.EXECUTION_TIMEOUT_MS!, 10)
    : 55_000;

const SLOW_COMPILERS: readonly RunnableLanguageId[] = ["go", "rust"];

function timeoutMessage(language: RunnableLanguageId): string {
  const seconds = Math.round(EXECUTION_TIMEOUT_MS / 1000);
  return SLOW_COMPILERS.includes(language)
    ? `Execution timed out after ${seconds}s. ${language === "go" ? "Go" : "Rust"} builds on the public Wandbox service often take close to a minute when it is busy. Please try again.`
    : `Execution timed out after ${seconds}s. The compiler service may be busy, or your program may be stuck in a loop or waiting for input.`;
}
const MAX_OUTPUT_LENGTH = 64_000;

interface CompilerRule {
  /** Matches stable release names; capture groups are numeric version parts. */
  pattern: RegExp;
  fallback: string;
}

export const COMPILER_RULES: Record<RunnableLanguageId, CompilerRule> = {
  javascript: { pattern: /^nodejs-(\d+)\.(\d+)\.(\d+)$/, fallback: "nodejs-20.17.0" },
  typescript: { pattern: /^typescript-(\d+)\.(\d+)\.(\d+)$/, fallback: "typescript-5.6.2" },
  python: { pattern: /^cpython-(3)\.(\d+)\.(\d+)$/, fallback: "cpython-3.14.10" },
  java: { pattern: /^openjdk-jdk-(\d+)\+(\d+)$/, fallback: "openjdk-jdk-22+36" },
  c: { pattern: /^gcc-(\d+)\.(\d+)\.(\d+)-c$/, fallback: "gcc-13.2.0-c" },
  cpp: { pattern: /^gcc-(\d+)\.(\d+)\.(\d+)$/, fallback: "gcc-13.2.0" },
  go: { pattern: /^go-(\d+)\.(\d+)\.(\d+)$/, fallback: "go-1.27.4" },
  rust: { pattern: /^rust-(\d+)\.(\d+)\.(\d+)$/, fallback: "rust-1.100.0" },
};

function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Pick the newest stable compiler for a language from Wandbox's list. */
export function pickCompiler(language: RunnableLanguageId, available: readonly string[]): string {
  const rule = COMPILER_RULES[language];
  let best: { name: string; version: number[] } | null = null;
  for (const name of available) {
    const match = rule.pattern.exec(name);
    if (!match) continue;
    const version = match.slice(1).map(Number);
    if (!best || compareVersions(version, best.version) > 0) best = { name, version };
  }
  return best?.name ?? rule.fallback;
}

let compilerCache: { names: string[]; expiresAt: number } | null = null;

async function listCompilers(fetchImpl: typeof fetch): Promise<string[]> {
  if (compilerCache && Date.now() < compilerCache.expiresAt) return compilerCache.names;
  try {
    const res = await fetchImpl(`${WANDBOX}/list.json`, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = (await res.json()) as { name?: unknown }[];
    const names = list.map((c) => c.name).filter((n): n is string => typeof n === "string");
    compilerCache = { names, expiresAt: Date.now() + LIST_TTL_MS };
  } catch (error) {
    console.warn("[execute] Could not load Wandbox compiler list, using fallbacks:", error);
    compilerCache = { names: [], expiresAt: Date.now() + LIST_FAILURE_TTL_MS };
  }
  return compilerCache.names;
}

export function resetCompilerCache() {
  compilerCache = null;
}

/**
 * Wandbox saves Java source as prog.java, so a top-level `public class Main`
 * fails to compile ("should be declared in a file named Main.java").
 * Dropping `public` from top-level type declarations is behavior-preserving
 * for single-file programs.
 */
export function prepareSource(language: RunnableLanguageId, code: string): string {
  if (language !== "java") return code;
  return code.replace(
    /^public\s+(?=(?:(?:final|abstract|sealed|non-sealed|strictfp)\s+)*(?:class|interface|enum|record)\b)/gm,
    ""
  );
}

export class ExecutionError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfterSeconds?: number) {
    super(message);
    this.name = "ExecutionError";
  }
}

export interface ExecutionResult {
  compiler: string;
  stdout: string;
  stderr: string;
  /** Compiler diagnostics (compile errors). Empty when compilation succeeded. */
  compileOutput: string;
  exitCode: number | null;
  signal: string | null;
  /** True when the code failed to compile and never ran. */
  compileFailed: boolean;
  durationMs: number;
}

function clip(text: unknown): string {
  const s = typeof text === "string" ? text : "";
  return s.length > MAX_OUTPUT_LENGTH ? `${s.slice(0, MAX_OUTPUT_LENGTH)}\n… (output truncated)` : s;
}

/** Normalise Wandbox's response shape into ExecutionResult. */
export function normaliseWandboxResult(
  data: Record<string, unknown>,
  compiler: string,
  durationMs: number
): ExecutionResult {
  const rawStatus = data.status;
  const exitCode =
    rawStatus === undefined || rawStatus === null || rawStatus === ""
      ? null
      : Number.parseInt(String(rawStatus), 10);
  const compileOutput = clip(data.compiler_error);
  const stdout = clip(data.program_output);
  const stderr = clip(data.program_error);
  return {
    compiler,
    stdout,
    stderr,
    compileOutput,
    exitCode: Number.isNaN(exitCode) ? null : exitCode,
    signal:
      typeof data.signal === "string" && data.signal
        ? data.signal
        : exitCode === 137
          ? "Killed: time or memory limit exceeded"
          : null,
    compileFailed: Boolean(compileOutput.trim()) && exitCode !== 0 && !stdout && !stderr,
    durationMs,
  };
}

export async function runCode(
  input: { language: RunnableLanguageId; code: string; stdin: string },
  fetchImpl: typeof fetch = fetch
): Promise<ExecutionResult> {
  const compiler = pickCompiler(input.language, await listCompilers(fetchImpl));
  const started = Date.now();

  let res: Response;
  try {
    res = await fetchImpl(`${WANDBOX}/compile.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        compiler,
        code: prepareSource(input.language, input.code),
        stdin: input.stdin,
      }),
      signal: AbortSignal.timeout(EXECUTION_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new ExecutionError(timeoutMessage(input.language), 504);
    }
    throw new ExecutionError("Could not reach the code execution service.", 502);
  }

  if (res.status === 429) {
    throw new ExecutionError(
      "The code execution service is rate-limiting requests. Wait a few seconds and run again.",
      429,
      10
    );
  }
  if (res.status === 504) {
    throw new ExecutionError(timeoutMessage(input.language), 504);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (/unknown compiler/i.test(text)) resetCompilerCache();
    console.error(`[execute] Wandbox HTTP ${res.status} for ${compiler}: ${text.slice(0, 200)}`);
    throw new ExecutionError("The code execution service is unavailable. Please try again.", 502);
  }

  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data) throw new ExecutionError("The code execution service returned an invalid response.", 502);
  return normaliseWandboxResult(data, compiler, Date.now() - started);
}
