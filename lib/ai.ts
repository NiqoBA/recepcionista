import OpenAI from "openai";

export type ChatModelProvider = "openai" | "deepseek";

const DEFAULTS: Record<ChatModelProvider, { model: string; baseURL?: string }> = {
  openai: { model: "gpt-4o-mini" },
  deepseek: { model: "deepseek-chat", baseURL: "https://api.deepseek.com" },
};

let openaiClient: OpenAI | null = null;
let deepseekClient: OpenAI | null = null;

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name}`);
  return v;
}

export function getChatProvider(): ChatModelProvider {
  const raw = (process.env.CHAT_MODEL_PROVIDER ?? "openai").toLowerCase();
  if (raw !== "openai" && raw !== "deepseek") {
    throw new Error(
      `Invalid CHAT_MODEL_PROVIDER="${raw}" (expected openai|deepseek)`,
    );
  }
  return raw;
}

/** Resolved chat model name (env override or provider default). */
export function getChatModelName(): string {
  const fromEnv = process.env.CHAT_MODEL_NAME?.trim();
  if (fromEnv) return fromEnv;
  return DEFAULTS[getChatProvider()].model;
}

export function getOpenAI(): OpenAI {
  if (openaiClient) return openaiClient;
  openaiClient = new OpenAI({ apiKey: requireEnv("OPENAI_API_KEY") });
  return openaiClient;
}

export function getDeepSeek(): OpenAI {
  if (deepseekClient) return deepseekClient;
  deepseekClient = new OpenAI({
    apiKey: requireEnv("DEEPSEEK_API_KEY"),
    baseURL: DEFAULTS.deepseek.baseURL,
  });
  return deepseekClient;
}

/** Chat LLM client selected by CHAT_MODEL_PROVIDER. */
export function getChatClient(): OpenAI {
  return getChatProvider() === "deepseek" ? getDeepSeek() : getOpenAI();
}

export const EMBEDDING_MODEL = "text-embedding-3-small";
