// ABOUTME: Kiro API client for fetching models and usage limits.
// ABOUTME: Replaces hardcoded model list with dynamic fetch from ListAvailableModels.

import type { OAuthCredentials } from "@earendil-works/pi-ai";
import type { KiroCredentials } from "./oauth.js";

const JSON_HEADERS = {
  "Content-Type": "application/x-amz-json-1.0",
  "User-Agent": "pi-provider-kiro",
} as const;

export interface KiroModel {
  modelId: string;
  modelName: string;
  description?: string;
  tokenLimits: {
    maxInputTokens: number;
    maxOutputTokens: number;
  };
  supportedInputTypes: ("TEXT" | "IMAGE")[];
  rateMultiplier: number;
  rateUnit: string;
  promptCaching?: {
    supportsPromptCaching: boolean;
  };
}

export interface ListAvailableModelsResponse {
  defaultModel?: KiroModel;
  models: KiroModel[];
}

// Map SSO region to API region (same logic as in models.ts)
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

function getApiRegion(credentials: OAuthCredentials): string {
  const ssoRegion = (credentials as KiroCredentials).region;
  if (!ssoRegion) return "us-east-1";
  return API_REGION_MAP[ssoRegion] ?? ssoRegion;
}

function getEndpoint(credentials: OAuthCredentials): string {
  return `https://q.${getApiRegion(credentials)}.amazonaws.com/?origin=KIRO_CLI`;
}

async function postOperation<TResponse>(
  credentials: OAuthCredentials,
  target: string,
  body: Record<string, unknown>,
): Promise<TResponse> {
  const response = await fetch(getEndpoint(credentials), {
    method: "POST",
    headers: {
      ...JSON_HEADERS,
      Authorization: `Bearer ${credentials.access}`,
      "X-Amz-Target": target,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${target} failed: ${response.status} ${response.statusText}${text ? ` ${text}` : ""}`);
  }

  return (await response.json()) as TResponse;
}

export async function fetchAvailableModels(credentials: OAuthCredentials): Promise<ListAvailableModelsResponse> {
  return postOperation<ListAvailableModelsResponse>(
    credentials,
    "AmazonCodeWhispererService.ListAvailableModels",
    { origin: "KIRO_CLI" },
  );
}
