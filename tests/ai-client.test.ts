import { describe, expect, it, vi } from "vitest";
import { buildRequestBody, streamChatCompletion } from "@/lib/ai/client";
import { getAIConfig, describeAIConfig } from "@/lib/ai/config";
import { AIError, parseRetryAfter } from "@/lib/ai/errors";
import { SSEParser, extractDeltaText } from "@/lib/ai/sse";
import { collect, delta, hangingFetch, jsonResponse, sseResponse } from "./helpers";

const messages = [{ role: "user" as const, content: "hi" }];
const xai = (overrides: Record<string, string> = {}) =>
  getAIConfig({ XAI_API_KEY: "xai-test", ...overrides });

describe("getAIConfig", () => {
  it("defaults to xAI with a current Grok model", () => {
    const c = getAIConfig({ XAI_API_KEY: "k" });
    expect(c.provider).toBe("xai");
    expect(c.baseUrl).toBe("https://api.x.ai/v1");
    expect(c.model).toBe("grok-4.3");
    expect(c.apiKey).toBe("k");
  });

  it("honours XAI_MODEL and numeric limits", () => {
    const c = getAIConfig({ XAI_API_KEY: "k", XAI_MODEL: "grok-4.7", AI_TIMEOUT_MS: "1000", AI_MAX_OUTPUT_TOKENS: "abc" });
    expect(c.model).toBe("grok-4.7");
    expect(c.timeoutMs).toBe(1000);
    expect(c.maxOutputTokens).toBe(8192); // invalid value falls back
  });

  it("auto-selects Groq when only a Groq key exists", () => {
    const c = getAIConfig({ GROQ_API_KEY: "g" });
    expect(c.provider).toBe("groq");
    expect(c.baseUrl).toBe("https://api.groq.com/openai/v1");
    expect(c.model).toBe("openai/gpt-oss-120b");
  });

  it("reads numbered keys (GROQ_API_KEY_1, _2, ...) in order and auto-selects Groq", () => {
    const c = getAIConfig({ GROQ_API_KEY_10: "g10", GROQ_API_KEY_2: "g2", GROQ_API_KEY_1: "g1", GROQ_API_KEY_X: "ignored" });
    expect(c.provider).toBe("groq");
    expect(c.apiKeys.map((k) => k.env)).toEqual(["GROQ_API_KEY_1", "GROQ_API_KEY_2", "GROQ_API_KEY_10"]);
    expect(c.apiKey).toBe("g1");
    expect(describeAIConfig(c).configured).toBe(true);
  });

  it("puts the unnumbered key first and skips blank and repeated keys", () => {
    const c = getAIConfig({ GROQ_API_KEY_1: "same", GROQ_API_KEY: "same", GROQ_API_KEY_2: "  ", GROQ_API_KEY_3: "other" });
    expect(c.apiKeys).toEqual([
      { env: "GROQ_API_KEY", value: "same" },
      { env: "GROQ_API_KEY_3", value: "other" },
    ]);
  });

  it("still prefers xAI when a numbered xAI key exists", () => {
    const c = getAIConfig({ XAI_API_KEY_1: "x", GROQ_API_KEY_1: "g" });
    expect(c.provider).toBe("xai");
    expect(c.apiKey).toBe("x");
  });

  it("names both providers' variables when nothing is configured", () => {
    expect(getAIConfig({}).keyEnv).toBe("XAI_API_KEY (xAI) or GROQ_API_KEY (Groq)");
    expect(getAIConfig({ AI_PROVIDER: "groq" }).keyEnv).toBe("GROQ_API_KEY");
  });

  it("lets AI_PROVIDER force a provider and reports unknown values", () => {
    expect(getAIConfig({ AI_PROVIDER: "xai", GROQ_API_KEY: "g" }).apiKey).toBeUndefined();
    expect(getAIConfig({ AI_PROVIDER: "gemini" }).configError).toMatch(/Unsupported AI_PROVIDER/);
  });

  it("never exposes the key in its public description", () => {
    const d = describeAIConfig(getAIConfig({ XAI_API_KEY: "secret-value" }));
    expect(JSON.stringify(d)).not.toContain("secret-value");
    expect(d).toEqual({ provider: "xai", model: "grok-4.3", configured: true });
  });
});

describe("buildRequestBody", () => {
  it("uses max_completion_tokens and never sends params Grok reasoning models reject", () => {
    const body = buildRequestBody(xai(), messages);
    expect(body).toMatchObject({ model: "grok-4.3", stream: true, max_completion_tokens: 8192 });
    expect(body).not.toHaveProperty("max_tokens");
    expect(body).not.toHaveProperty("stop");
    expect(body).not.toHaveProperty("presence_penalty");
    expect(body).not.toHaveProperty("frequency_penalty");
    expect(body).not.toHaveProperty("reasoning_effort");
  });

  it("adds reasoning_effort only when configured", () => {
    expect(buildRequestBody(xai({ XAI_REASONING_EFFORT: "high" }), messages).reasoning_effort).toBe("high");
  });

  it("hides Groq reasoning traces", () => {
    const body = buildRequestBody(getAIConfig({ GROQ_API_KEY: "g" }), messages);
    expect(body.include_reasoning).toBe(false);
  });
});

describe("SSEParser", () => {
  it("reassembles events split across arbitrary chunk boundaries", () => {
    const parser = new SSEParser();
    const raw = `data: ${delta("Hel")}\n\ndata: ${delta("lo")}\r\n\r\n: keep-alive\n\ndata: [DONE]\n\n`;
    const out: string[] = [];
    for (const ch of raw) out.push(...parser.push(ch));
    out.push(...parser.flush());
    expect(out.map((p) => (p === "[DONE]" ? p : extractDeltaText(p)))).toEqual(["Hel", "lo", "[DONE]"]);
  });

  it("ignores reasoning_content and surfaces provider errors", () => {
    expect(extractDeltaText(JSON.stringify({ choices: [{ delta: { reasoning_content: "thinking" } }] }))).toBe("");
    expect(() => extractDeltaText(JSON.stringify({ error: { message: "overloaded" } }))).toThrow(AIError);
  });
});

describe("streamChatCompletion", () => {
  it("rejects with not_configured when no key is set, without calling the network", async () => {
    const fetchImpl = vi.fn();
    const err = await streamChatCompletion(messages, { config: getAIConfig({}), fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(AIError);
    expect(err.kind).toBe("not_configured");
    expect(err.status).toBe(503);
    expect(err.message).toContain("XAI_API_KEY");
    expect(err.message).toContain("GROQ_API_KEY");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("moves on to the next key when one is rejected as invalid", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: { message: "Invalid API Key" } }, 401))
      .mockResolvedValueOnce(sseResponse([delta("ok"), "[DONE]"]));
    const config = getAIConfig({ GROQ_API_KEY_1: "bad-key", GROQ_API_KEY_2: "good-key" });
    const stream = await streamChatCompletion(messages, { config, fetchImpl });
    expect(await collect(stream.deltas)).toBe("ok");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1][1].headers.Authorization).toBe("Bearer good-key");
    // Logs name the variable, never the key.
    const logged = JSON.stringify([...warn.mock.calls, ...error.mock.calls]);
    expect(logged).toContain("GROQ_API_KEY_1");
    expect(logged).not.toContain("bad-key");
    warn.mockRestore();
    error.mockRestore();
  });

  it("does not switch keys on a rate limit", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: { message: "slow down" } }, 429, { "retry-after": "5" }));
    const config = getAIConfig({ GROQ_API_KEY_1: "a", GROQ_API_KEY_2: "b" });
    const err = await streamChatCompletion(messages, { config, fetchImpl }).catch((e) => e);
    expect(err.kind).toBe("rate_limit");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it("reports an auth error naming every key when all are rejected", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = vi.fn().mockImplementation(async () => jsonResponse({ error: { message: "Invalid API Key" } }, 401));
    const config = getAIConfig({ GROQ_API_KEY_1: "a", GROQ_API_KEY_2: "b" });
    const err = await streamChatCompletion(messages, { config, fetchImpl }).catch((e) => e);
    expect(err.kind).toBe("auth");
    expect(err.message).toContain("GROQ_API_KEY_1 / GROQ_API_KEY_2");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    warn.mockRestore();
    error.mockRestore();
  });

  it("posts an OpenAI-compatible request and streams deltas", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse([delta("## Over"), delta("view\n"), delta("Done."), "[DONE]"], { chunkSize: 7 })
    );
    const stream = await streamChatCompletion(messages, { config: xai(), fetchImpl });
    expect(await collect(stream.deltas)).toBe("## Overview\nDone.");

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.x.ai/v1/chat/completions");
    expect(init.headers.Authorization).toBe("Bearer xai-test");
    expect(JSON.parse(init.body).messages).toEqual(messages);
  });

  it.each([
    [401, {}, "auth", 502],
    [403, {}, "auth", 502],
    [404, {}, "model_not_found", 502],
    [400, {}, "bad_request", 502],
    [500, {}, "upstream", 502],
    [503, {}, "upstream", 502],
  ])("maps provider HTTP %i to %s", async (status, headers, kind, ourStatus) => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: { message: "nope" } }, status, headers));
    const err = await streamChatCompletion(messages, { config: xai(), fetchImpl }).catch((e) => e);
    expect(err.kind).toBe(kind);
    expect(err.status).toBe(ourStatus);
  });

  it("recognises xAI's real invalid-key response (HTTP 400, string error) as an auth error", async () => {
    // Captured from api.x.ai during end-to-end testing with an invalid key.
    const body = { code: "invalid-argument", error: "Incorrect API key provided. You can obtain an API key from https://console.x.ai." };
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(body, 400));
    const err = await streamChatCompletion(messages, { config: xai(), fetchImpl }).catch((e) => e);
    expect(err.kind).toBe("auth");
    expect(err.message).toContain("XAI_API_KEY");
  });

  it("maps 429 to rate_limit and keeps Retry-After", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: { message: "slow down" } }, 429, { "retry-after": "12" }));
    const err = await streamChatCompletion(messages, { config: xai(), fetchImpl }).catch((e) => e);
    expect(err.kind).toBe("rate_limit");
    expect(err.status).toBe(429);
    expect(err.retryAfterSeconds).toBe(12);
  });

  it("maps network failures to a network error", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const err = await streamChatCompletion(messages, { config: xai(), fetchImpl }).catch((e) => e);
    expect(err.kind).toBe("network");
  });

  it("times out a provider that never responds", async () => {
    const err = await streamChatCompletion(messages, {
      config: xai({ AI_TIMEOUT_MS: "30" }),
      fetchImpl: hangingFetch,
    }).catch((e) => e);
    expect(err.kind).toBe("timeout");
    expect(err.status).toBe(504);
  });

  it("aborts the upstream request when the caller disconnects", async () => {
    const caller = new AbortController();
    const promise = streamChatCompletion(messages, { config: xai(), fetchImpl: hangingFetch, signal: caller.signal });
    caller.abort();
    const err = await promise.catch((e) => e);
    expect(err.kind).toBe("aborted");
  });

  it("throws from the stream when the connection drops mid-answer", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(sseResponse([delta("partial")], { failAfterBody: true }));
    const stream = await streamChatCompletion(messages, { config: xai(), fetchImpl });
    await expect(collect(stream.deltas)).rejects.toBeInstanceOf(AIError);
  });
});

describe("parseRetryAfter", () => {
  it("parses seconds and HTTP dates", () => {
    expect(parseRetryAfter("7")).toBe(7);
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 0)).toBe(10);
    expect(parseRetryAfter(null)).toBeUndefined();
  });
});
