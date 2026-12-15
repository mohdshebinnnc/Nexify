import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ExecutionError,
  normaliseWandboxResult,
  pickCompiler,
  prepareSource,
  resetCompilerCache,
  runCode,
} from "@/lib/execution";
import { rateLimit, resetRateLimits } from "@/lib/rate-limit";
import { jsonResponse } from "./helpers";

const LIST = [
  "cpython-head", "cpython-2.7.18", "cpython-3.9.25", "cpython-3.15.2", "cpython-3.14.10", "pypy-3.12-v8.0.1",
  "go-1.27.4", "go-1.9.7", "go-1.26.11",
  "rust-1.100.0", "rust-1.99.1",
  "gcc-head", "gcc-13.2.0", "gcc-9.3.0", "gcc-13.2.0-c", "gcc-head-c",
  "openjdk-jdk-22+36", "openjdk-jdk-21+35",
  "nodejs-20.17.0", "nodejs-18.20.4", "typescript-5.6.2",
];

describe("pickCompiler", () => {
  it("chooses the newest stable release with numeric (not lexical) ordering", () => {
    expect(pickCompiler("python", LIST)).toBe("cpython-3.15.2");
    expect(pickCompiler("go", LIST)).toBe("go-1.27.4"); // 1.27 > 1.9
    expect(pickCompiler("rust", LIST)).toBe("rust-1.100.0"); // 100 > 99
    expect(pickCompiler("cpp", LIST)).toBe("gcc-13.2.0");
    expect(pickCompiler("c", LIST)).toBe("gcc-13.2.0-c");
    expect(pickCompiler("java", LIST)).toBe("openjdk-jdk-22+36");
    expect(pickCompiler("javascript", LIST)).toBe("nodejs-20.17.0");
    expect(pickCompiler("typescript", LIST)).toBe("typescript-5.6.2");
  });

  it("falls back to a known compiler when the list is unavailable", () => {
    expect(pickCompiler("python", [])).toBe("cpython-3.14.10");
  });
});

describe("prepareSource", () => {
  it("drops `public` from top-level Java types so Wandbox's prog.java compiles", () => {
    const src = "import java.util.*;\npublic class Main {\n    public static class Inner {}\n    public static void main(String[] a) {}\n}\npublic final class Other {}";
    const out = prepareSource("java", src);
    expect(out).toContain("\nclass Main {");
    expect(out).toContain("\nfinal class Other {}");
    expect(out).toContain("    public static class Inner {}"); // nested types untouched
    expect(out).toContain("public static void main");
  });

  it("leaves other languages untouched", () => {
    expect(prepareSource("python", "public class X")).toBe("public class X");
  });
});

describe("normaliseWandboxResult", () => {
  it("separates compile errors from program output", () => {
    const r = normaliseWandboxResult({ status: "1", compiler_error: "error: 'x' was not declared" }, "gcc-13.2.0", 5);
    expect(r).toMatchObject({ exitCode: 1, compileFailed: true, stdout: "", stderr: "" });
  });

  it("reports runtime errors on stderr with the exit code", () => {
    const r = normaliseWandboxResult({ status: "1", program_error: "ZeroDivisionError", program_output: "" }, "cpython", 5);
    expect(r).toMatchObject({ exitCode: 1, compileFailed: false, stderr: "ZeroDivisionError" });
  });

  it("handles signals and missing status", () => {
    expect(normaliseWandboxResult({ signal: "Killed" }, "c", 1)).toMatchObject({ exitCode: null, signal: "Killed" });
  });

  it("explains exit code 137 (killed by the sandbox)", () => {
    expect(normaliseWandboxResult({ status: "137" }, "cpython", 1).signal).toMatch(/time or memory limit/);
  });
});

describe("runCode", () => {
  beforeEach(() => resetCompilerCache());

  const listResponse = () => jsonResponse(LIST.map((name) => ({ name })), 200);

  it("resolves the compiler, rewrites Java and returns normalised output", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(listResponse())
      .mockResolvedValueOnce(jsonResponse({ status: "0", program_output: "hello\n" }, 200));
    const result = await runCode({ language: "java", code: "public class Main {}", stdin: "in" }, fetchImpl);
    expect(result).toMatchObject({ compiler: "openjdk-jdk-22+36", stdout: "hello\n", exitCode: 0 });
    const body = JSON.parse(fetchImpl.mock.calls[1][1].body);
    expect(body).toEqual({ compiler: "openjdk-jdk-22+36", code: "class Main {}", stdin: "in" });
  });

  it("caches the compiler list between runs", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(listResponse())
      .mockImplementation(async () => jsonResponse({ status: "0" }, 200));
    await runCode({ language: "go", code: "x", stdin: "" }, fetchImpl);
    await runCode({ language: "go", code: "x", stdin: "" }, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(3); // 1 list + 2 compiles
  });

  it("maps Wandbox rate limiting to a 429 ExecutionError", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(listResponse()).mockResolvedValueOnce(new Response("", { status: 429 }));
    const err = await runCode({ language: "python", code: "x", stdin: "" }, fetchImpl).catch((e) => e);
    expect(err).toBeInstanceOf(ExecutionError);
    expect(err.status).toBe(429);
  });

  it("maps Wandbox's own gateway timeout to a 504 with a Go-specific hint", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(listResponse()).mockResolvedValueOnce(new Response("", { status: 504 }));
    const err = await runCode({ language: "go", code: "x", stdin: "" }, fetchImpl).catch((e) => e);
    expect(err.status).toBe(504);
    expect(err.message).toMatch(/Go builds/);
  });

  it("maps timeouts to 504", async () => {
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    const fetchImpl = vi.fn().mockResolvedValueOnce(listResponse()).mockRejectedValueOnce(timeout);
    const err = await runCode({ language: "python", code: "x", stdin: "" }, fetchImpl).catch((e) => e);
    expect(err.status).toBe(504);
  });

  it("still runs with fallback compilers when the list endpoint is down", async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(jsonResponse({ status: "0", program_output: "ok" }, 200));
    const result = await runCode({ language: "python", code: "print('ok')", stdin: "" }, fetchImpl);
    expect(result.compiler).toBe("cpython-3.14.10");
  });
});

describe("rateLimit", () => {
  beforeEach(() => resetRateLimits());

  it("allows `limit` requests per window, then rejects with Retry-After", () => {
    for (let i = 0; i < 3; i++) expect(rateLimit("k", { limit: 3, now: 1_000 }).ok).toBe(true);
    const blocked = rateLimit("k", { limit: 3, now: 31_000 });
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(30);
    expect(rateLimit("other", { limit: 3, now: 31_000 }).ok).toBe(true); // keys are independent
    expect(rateLimit("k", { limit: 3, now: 62_000 }).ok).toBe(true); // window reset
  });
});
