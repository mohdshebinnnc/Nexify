import { getAIConfig, type AIConfig } from "./config";
import { AIError, errorFromResponse, toAIError } from "./errors";
import { DONE, SSEParser, extractDeltaText } from "./sse";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface StreamOptions {
  /** Aborts the upstream request (e.g. when the browser disconnects). */
  signal?: AbortSignal;
  config?: AIConfig;
  fetchImpl?: typeof fetch;
}

export interface CompletionStream {
  /** Yields answer text deltas as they arrive. */
  deltas: AsyncGenerator<string, void, undefined>;
  model: string;
  provider: string;
}

/** Build the Chat Completions request body, adding provider-specific options. */
export function buildRequestBody(config: AIConfig, messages: ChatMessage[]) {
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    stream: true,
    // `max_tokens` is deprecated on xAI; both providers accept this name.
    max_completion_tokens: config.maxOutputTokens,
  };
  if (config.reasoningEffort) body.reasoning_effort = config.reasoningEffort;
  if (config.provider === "groq") {
    // Keep Groq reasoning models from mixing their reasoning trace into the answer.
    if (config.model.startsWith("openai/gpt-oss")) body.include_reasoning = false;
    else if (config.model.startsWith("qwen/")) body.reasoning_format = "hidden";
  }
  // Deliberately NOT sent: stop / presence_penalty / frequency_penalty, which
  // xAI reasoning models reject with HTTP 400.
  return body;
}

/**
 * Open a streaming chat completion.
 *
 * Resolves only once the provider has accepted the request (HTTP 2xx), so
 * authentication, rate-limit and model errors surface as a rejected promise
 * and can be returned to the browser with a proper status code before any
 * bytes are streamed. Failures after that point are thrown from `deltas`.
 *
 * A single deadline (AI_TIMEOUT_MS) covers both waiting for headers and
 * reading the body; when it fires, or the caller's signal aborts, the
 * upstream HTTP request is cancelled so no further tokens are billed.
 *
 * When several keys are configured (e.g. GROQ_API_KEY_1, GROQ_API_KEY_2), a key
 * the provider rejects as invalid is skipped and the next one is tried. Other
 * errors, including rate limits, are returned as-is.
 */
export async function streamChatCompletion(
  messages: ChatMessage[],
  opts: StreamOptions = {}
): Promise<CompletionStream> {
  const config = opts.config ?? getAIConfig();
  const fetchImpl = opts.fetchImpl ?? fetch;

  if (config.configError) {
    throw new AIError("not_configured", config.configError);
  }
  if (config.apiKeys.length === 0) {
    throw new AIError(
      "not_configured",
      `AI is not configured on the server. Set ${config.keyEnv} in .env.local and restart the server.`
    );
  }

  const controller = new AbortController();
  const onCallerAbort = () =>
    controller.abort(new AIError("aborted", "The request was cancelled by the client."));
  if (opts.signal?.aborted) onCallerAbort();
  opts.signal?.addEventListener("abort", onCallerAbort, { once: true });

  const deadline = setTimeout(
    () =>
      controller.abort(
        new AIError(
          "timeout",
          `The AI provider did not finish within ${Math.round(config.timeoutMs / 1000)}s. Please try again.`
        )
      ),
    config.timeoutMs
  );
  const cleanup = () => {
    clearTimeout(deadline);
    opts.signal?.removeEventListener("abort", onCallerAbort);
  };

  const requestBody = JSON.stringify(buildRequestBody(config, messages));
  let response: Response | undefined;
  for (const [index, key] of config.apiKeys.entries()) {
    try {
      response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key.value}`,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: requestBody,
        signal: controller.signal,
      });
    } catch (err) {
      cleanup();
      throw toAIError(err, controller.signal);
    }
    if (response.ok) break;

    const body = await response.text().catch(() => "");
    const error = errorFromResponse(response.status, body, response.headers, config);
    // Log the env var name only, never the key itself.
    console.error(
      `[ai] ${config.provider}/${config.model} HTTP ${response.status} (${key.env}): ${body.slice(0, 500)}`
    );
    const next = config.apiKeys[index + 1];
    if (error.kind === "auth" && next) {
      console.warn(`[ai] ${key.env} was rejected; trying ${next.env}.`);
      continue;
    }
    cleanup();
    throw error;
  }
  if (!response?.body) {
    cleanup();
    throw new AIError("upstream", "The AI provider returned an empty response.");
  }

  const body = response.body;
  async function* deltas(): AsyncGenerator<string, void, undefined> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = new SSEParser();
    let finished = false;
    try {
      while (true) {
        let chunk: ReadableStreamReadResult<Uint8Array>;
        try {
          chunk = await reader.read();
        } catch (err) {
          throw toAIError(err, controller.signal);
        }
        const payloads = chunk.done
          ? [...parser.push(decoder.decode()), ...parser.flush()]
          : parser.push(decoder.decode(chunk.value, { stream: true }));
        for (const payload of payloads) {
          if (payload === DONE) {
            finished = true;
            return;
          }
          const text = extractDeltaText(payload);
          if (text) yield text;
        }
        if (chunk.done) {
          finished = true;
          return;
        }
      }
    } finally {
      cleanup();
      if (!finished) {
        // Consumer stopped early or an error occurred: cancel the upstream request.
        controller.abort(new AIError("aborted", "Stream closed before completion."));
      }
      // Release the connection even if bytes remain after [DONE].
      reader.cancel().catch(() => {});
    }
  }

  return { deltas: deltas(), model: config.model, provider: config.provider };
}
