import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fetchAvailableModels, type KiroModel, type ListAvailableModelsResponse } from "../src/api.js";

describe("Feature: Kiro API Client", () => {
  // getRegion is now internal - test endpoint behavior instead

  describe("fetchAvailableModels", () => {
    const originalFetch = global.fetch;

    beforeEach(() => {
      vi.stubGlobal("fetch", vi.fn());
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      global.fetch = originalFetch;
    });

    it("calls ListAvailableModels with correct headers", async () => {
      const mockResponse: ListAvailableModelsResponse = {
        models: [
          {
            modelId: "claude-sonnet-4.5",
            modelName: "claude-sonnet-4.5",
            tokenLimits: { maxInputTokens: 200000, maxOutputTokens: 64000 },
            supportedInputTypes: ["TEXT", "IMAGE"],
            rateMultiplier: 1.3,
            rateUnit: "Credit",
          },
        ],
      };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      } as Response);

      const creds = { access: "test-token", region: "us-east-1" } as any;
      const result = await fetchAvailableModels(creds);

      expect(fetch).toHaveBeenCalledWith(
        "https://q.us-east-1.amazonaws.com/?origin=KIRO_CLI",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            "X-Amz-Target": "AmazonCodeWhispererService.ListAvailableModels",
            Authorization: "Bearer test-token",
          }),
          body: JSON.stringify({ origin: "KIRO_CLI" }),
        }),
      );

      expect(result.models).toHaveLength(1);
      expect(result.models[0].modelId).toBe("claude-sonnet-4.5");
    });

    it("throws on API error", async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        text: async () => '{"message":"Access denied"}',
      } as Response);

      const creds = { access: "bad-token" } as any;

      await expect(fetchAvailableModels(creds)).rejects.toThrow(
        "AmazonCodeWhispererService.ListAvailableModels failed: 403 Forbidden",
      );
    });

    it("uses eu-central-1 endpoint for eu-west-1 credentials", async () => {
      const mockResponse: ListAvailableModelsResponse = { models: [] };

      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      } as Response);

      const creds = { access: "token", region: "eu-west-1" } as any;
      await fetchAvailableModels(creds);

      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining("q.eu-central-1.amazonaws.com"),
        expect.any(Object),
      );
    });
  });
});
