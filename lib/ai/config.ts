/**
 * AI provider configuration, resolved from server-side environment variables only.
 *
 * Nexify talks to an OpenAI-compatible Chat Completions endpoint. The default
 * provider is xAI (Grok). Groq Cloud is supported as an alternative because it
 * exposes the same wire format, so switching is purely configuration.
 *
 * Each provider's key can be given as `<NAME>` and/or numbered `<NAME>_1`,
 * `<NAME>_2`, ... (e.g. GROQ_API_KEY_1, GROQ_API_KEY_2). They are tried in that
 * order; a later key is used only if an earlier one is rejected as invalid.
 *
 * None of these variables are prefixed with NEXT_PUBLIC_, so Next.js never
 * inlines them into client bundles.
 */
export type AIProviderId = "xai" | "groq";

interface ProviderDefinition {
  label: string;
  baseUrl: string;
  keyEnv: string;
  modelEnv: string;
  reasoningEffortEnv: string;
  defaultModel: string;
}

export const PROVIDERS: Record<AIProviderId, ProviderDefinition> = {
  xai: {
    label: "xAI Grok",
    baseUrl: "https://api.x.ai/v1",
    keyEnv: "XAI_API_KEY",
    modelEnv: "XAI_MODEL",
    reasoningEffortEnv: "XAI_REASONING_EFFORT",
    // grok-4.3: current xAI model with configurable (default "low") reasoning,
    // 1M-token context and the lowest per-token price of the grok-4.x line.
    // For maximum quality set XAI_MODEL=grok-4.7 (xAI's recommendation for code).
    defaultModel: "grok-4.3",
  },
  groq: {
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    keyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL",
    reasoningEffortEnv: "GROQ_REASONING_EFFORT",
    defaultModel: "openai/gpt-oss-120b",
  },
};

/** One configured API key and the env var it came from (the name is safe to log). */
export interface APIKey {
  env: string;
  value: string;
}

export interface AIConfig {
  provider: AIProviderId;
  providerLabel: string;
  baseUrl: string;
  model: string;
  /** First configured key (kept for callers that only need one). */
  apiKey: string | undefined;
  /** Every configured key for the provider, in the order they are tried. */
  apiKeys: APIKey[];
  /** Env var name(s) to mention in actionable error messages. */
  keyEnv: string;
  modelEnv: string;
  maxOutputTokens: number;
  timeoutMs: number;
  reasoningEffort: string | undefined;
  /** Set when AI_PROVIDER has an unsupported value. */
  configError?: string;
}

type Env = Record<string, string | undefined>;

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function clean(value: string | undefined): string | undefined {
  const v = value?.trim();
  return v ? v : undefined;
}

/**
 * Keys for one provider: `NAME` first, then `NAME_1`, `NAME_2`, ... in numeric
 * order. Empty values and repeated keys are skipped.
 */
export function readAPIKeys(env: Env, name: string): APIKey[] {
  const numbered = Object.keys(env)
    .map((key) => ({ key, match: key.match(new RegExp(`^${name}_(\\d+)$`)) }))
    .filter((entry): entry is { key: string; match: RegExpMatchArray } => entry.match !== null)
    .sort((a, b) => Number(a.match[1]) - Number(b.match[1]))
    .map((entry) => entry.key);

  const keys: APIKey[] = [];
  for (const envName of [name, ...numbered]) {
    const value = clean(env[envName]);
    if (value && !keys.some((k) => k.value === value)) keys.push({ env: envName, value });
  }
  return keys;
}

export function getAIConfig(env: Env = process.env): AIConfig {
  const requested = clean(env.AI_PROVIDER)?.toLowerCase();
  const xaiKeys = readAPIKeys(env, PROVIDERS.xai.keyEnv);
  const groqKeys = readAPIKeys(env, PROVIDERS.groq.keyEnv);
  let provider: AIProviderId;
  let configError: string | undefined;
  const forced = requested === "xai" || requested === "groq";

  if (requested === "xai" || requested === "groq") {
    provider = requested;
  } else {
    if (requested) {
      configError = `Unsupported AI_PROVIDER "${requested}". Use "xai" or "groq".`;
    }
    // Auto-detect: prefer xAI, fall back to Groq if only Groq keys are present.
    provider = xaiKeys.length === 0 && groqKeys.length > 0 ? "groq" : "xai";
  }

  const def = PROVIDERS[provider];
  const apiKeys = provider === "groq" ? groqKeys : xaiKeys;
  let keyEnv: string;
  if (apiKeys.length > 0) keyEnv = apiKeys.map((k) => k.env).join(" / ");
  else if (forced) keyEnv = def.keyEnv;
  // Nothing configured and no provider chosen: either key would work.
  else keyEnv = `${PROVIDERS.xai.keyEnv} (xAI) or ${PROVIDERS.groq.keyEnv} (Groq)`;

  return {
    provider,
    providerLabel: def.label,
    baseUrl: def.baseUrl,
    model: clean(env[def.modelEnv]) ?? def.defaultModel,
    apiKey: apiKeys[0]?.value,
    apiKeys,
    keyEnv,
    modelEnv: def.modelEnv,
    maxOutputTokens: positiveInt(env.AI_MAX_OUTPUT_TOKENS, 8192),
    timeoutMs: positiveInt(env.AI_TIMEOUT_MS, 55_000),
    reasoningEffort: clean(env[def.reasoningEffortEnv]),
    configError,
  };
}

/** Public, secret-free description of the active configuration (for /api/health). */
export function describeAIConfig(config: AIConfig = getAIConfig()) {
  return {
    provider: config.provider,
    model: config.model,
    configured: Boolean(config.apiKey) && !config.configError,
  };
}
