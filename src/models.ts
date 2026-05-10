// Feature 2: Model Definitions

import type { Api, Model } from "@earendil-works/pi-ai";
import type { KiroModel } from "./api.js";

// Known model IDs that support extended thinking (reasoning)
const REASONING_MODELS = new Set([
  "auto",
  "claude-opus-4.7",
  "claude-opus-4.6",
  "claude-opus-4.6-1m",
  "claude-sonnet-4.6",
  "claude-sonnet-4.6-1m",
  "claude-opus-4.5",
  "claude-sonnet-4.5",
  "claude-sonnet-4",
  "deepseek-3.2",
  "kimi-k2.5",
  "glm-5",
  "qwen3-coder-next",
  "qwen3-coder-480b",
  "agi-nova-beta-1m",
]);

// Convert pi format (dashes) to Kiro format (dots): claude-sonnet-4-5 -> claude-sonnet-4.5
export function resolveKiroModel(modelId: string): string {
  return modelId.replace(/(\d)-(\d)/g, "$1.$2");
}

/**
 * Map an SSO/OIDC region to the Kiro API region.
 *
 * The Kiro Q API is only deployed in a subset of regions. Tokens issued by
 * an SSO instance in e.g. eu-west-1 must be sent to the eu-central-1 API
 * endpoint. This mirrors the endpoint resolution that kiro-cli performs
 * internally via the AWS SDK partition resolver.
 */
const API_REGION_MAP: Record<string, string> = {
  "us-west-1": "us-east-1",
  "us-west-2": "us-east-1",
  "us-east-2": "us-east-1",
  "ap-southeast-1": "us-east-1",
  "ap-southeast-2": "us-east-1",
  "ap-northeast-1": "us-east-1",
  "ap-south-1": "us-east-1",
  "eu-west-1": "eu-central-1",
  "eu-west-2": "eu-central-1",
  "eu-west-3": "eu-central-1",
  "eu-north-1": "eu-central-1",
  "eu-south-1": "eu-central-1",
  "eu-south-2": "eu-central-1",
  "eu-central-2": "eu-central-1",
};

export function resolveApiRegion(ssoRegion: string | undefined): string {
  if (!ssoRegion) return "us-east-1";
  return API_REGION_MAP[ssoRegion] ?? ssoRegion;
}

// Map API model to pi model definition
const ZERO_COST = Object.freeze({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

export function mapKiroModel(model: KiroModel, apiRegion: string): Model<Api> {
  // Convert Kiro ID (dots) to pi ID (dashes)
  const piId = model.modelId.replace(/(\d)\.(\d)/g, "$1-$2");
  const input: ("text" | "image")[] = [];
  if (model.supportedInputTypes?.includes("TEXT")) input.push("text");
  if (model.supportedInputTypes?.includes("IMAGE")) input.push("image");

  return {
    id: piId,
    name: model.modelName || model.modelId,
    api: "kiro-api" as const,
    provider: "kiro" as const,
    baseUrl: `https://q.${apiRegion}.amazonaws.com/generateAssistantResponse`,
    reasoning: REASONING_MODELS.has(model.modelId),
    input,
    cost: ZERO_COST,
    contextWindow: model.tokenLimits?.maxInputTokens ?? 200000,
    maxTokens: model.tokenLimits?.maxOutputTokens ?? 64000,
  };
}

// Fetch models from API
export async function fetchKiroModels(credentials: { access: string }, apiRegion: string): Promise<Model<Api>[]> {
  const { fetchAvailableModels } = await import("./api.js");
  const response = await fetchAvailableModels(credentials as any);
  return response.models.map((m) => mapKiroModel(m, apiRegion));
}

// === Static fallback models (used when API fetch fails) ===

/**
 * Model availability per API region (allowlist).
 * Used as fallback when API fetch fails.
 */
const MODELS_BY_REGION: Record<string, Set<string>> = {
  "us-east-1": new Set([
    "claude-opus-4-7",
    "claude-opus-4-6",
    "claude-opus-4-6-1m",
    "claude-sonnet-4-6",
    "claude-sonnet-4-6-1m",
    "claude-opus-4-5",
    "claude-sonnet-4-5",
    "claude-sonnet-4",
    "claude-haiku-4-5",
    "deepseek-3-2",
    "kimi-k2-5",
    "minimax-m2-1",
    "minimax-m2-5",
    "glm-5",
    "qwen3-coder-next",
    "qwen3-coder-480b",
    "agi-nova-beta-1m",
    "auto",
  ]),
  "eu-central-1": new Set([
    "claude-opus-4-7",
    "claude-opus-4-6",
    "claude-sonnet-4-6",
    "claude-opus-4-5",
    "claude-sonnet-4-5",
    "claude-sonnet-4",
    "claude-haiku-4-5",
    "minimax-m2-1",
    "minimax-m2-5",
    "glm-5",
    "qwen3-coder-next",
    "auto",
  ]),
};

/** Filter a model list to only those available in the given API region.
 *  Unknown regions return an empty list — add the region to MODELS_BY_REGION. */
export function filterModelsByRegion<T extends { id: string }>(models: T[], apiRegion: string): T[] {
  const allowed = MODELS_BY_REGION[apiRegion];
  if (!allowed) {
    console.warn(
      `[pi-provider-kiro] Unknown API region "${apiRegion}" — no models available. Update MODELS_BY_REGION in models.ts.`,
    );
    return [];
  }
  return models.filter((m) => allowed.has(m.id));
}

const BASE_URL = "https://q.us-east-1.amazonaws.com/generateAssistantResponse";

// Static fallback model list (used before login or when API fetch fails)
export const kiroModels: Model<Api>[] = [
  // Auto — routes to optimal model per task
  {
    id: "auto",
    name: "Auto",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: 1000000,
    maxTokens: 64000,
  },
  // Claude Opus 4.7
  {
    id: "claude-opus-4-7",
    name: "Claude Opus 4.7",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: 1000000,
    maxTokens: 128000,
  },
  // Claude Opus 4.6
  {
    id: "claude-opus-4-6",
    name: "Claude Opus 4.6",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: 1000000,
    maxTokens: 32768,
  },
  // Claude Sonnet 4.6
  {
    id: "claude-sonnet-4-6",
    name: "Claude Sonnet 4.6",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: 1000000,
    maxTokens: 65536,
  },
  // Claude Sonnet 4.5
  {
    id: "claude-sonnet-4-5",
    name: "Claude Sonnet 4.5",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: 200000,
    maxTokens: 65536,
  },
  // Claude Sonnet 4
  {
    id: "claude-sonnet-4",
    name: "Claude Sonnet 4",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: 200000,
    maxTokens: 65536,
  },
  // Claude Haiku 4.5
  {
    id: "claude-haiku-4-5",
    name: "Claude Haiku 4.5",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: 200000,
    maxTokens: 65536,
  },
  // DeepSeek
  {
    id: "deepseek-3-2",
    name: "DeepSeek 3.2",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: true,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: 164000,
    maxTokens: 64000,
  },
  // MiniMax
  {
    id: "minimax-m2-5",
    name: "MiniMax M2.5",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: false,
    input: ["text"],
    cost: ZERO_COST,
    contextWindow: 196000,
    maxTokens: 64000,
  },
  {
    id: "minimax-m2-1",
    name: "MiniMax M2.1",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: 196000,
    maxTokens: 64000,
  },
  // GLM (Zhipu AI)
  {
    id: "glm-5",
    name: "GLM 5",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: false,
    input: ["text"],
    cost: ZERO_COST,
    contextWindow: 200000,
    maxTokens: 64000,
  },
  // Qwen (Alibaba)
  {
    id: "qwen3-coder-next",
    name: "Qwen3 Coder Next",
    api: "kiro-api",
    provider: "kiro",
    baseUrl: BASE_URL,
    reasoning: false,
    input: ["text", "image"],
    cost: ZERO_COST,
    contextWindow: 256000,
    maxTokens: 64000,
  },
];
