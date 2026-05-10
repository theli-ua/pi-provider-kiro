// Feature 1: Extension Registration
//
// Entry point that wires all features together via pi.registerProvider().

import type { Api, Model, OAuthCredentials } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { setExtensionContext } from "./login-ui.js";
import { filterModelsByRegion, kiroModels, resolveApiRegion } from "./models.js";
import type { KiroCredentials } from "./oauth.js";
import { loginKiro, modelsCache, refreshKiroToken } from "./oauth.js";
import { streamKiro } from "./stream.js";
import type { KiroProviderUsage } from "./usage.js";
import { fetchKiroUsage, formatUsageDisplay } from "./usage.js";

/**
 * Displays Kiro usage information in the terminal.
 * Matches kiro-cli output format.
 */
function displayUsage(usage: KiroProviderUsage, ctx: { ui: { setWidget?: (key: string, content: string[], options?: { placement?: "aboveEditor" | "belowEditor" }) => void; notify?: (msg: string, type?: "error" | "warning" | "info") => void } }): void {
  const output = formatUsageDisplay(usage);
  const lines = output.split("\n");
  ctx.ui.setWidget?.("kiro-usage", lines, { placement: "belowEditor" });
}

export default function (pi: ExtensionAPI) {
  // Register kiro-usage command
  pi.registerCommand("kiro-usage", {
    description: "Display Kiro account usage information",
    handler: async (_args, ctx) => {
      const credential = ctx.modelRegistry.authStorage.get("kiro");
      if (!credential || credential.type !== "oauth") {
        ctx.ui.notify("Not logged in to Kiro. Run /login first.", "warning");
        return;
      }

      try {
        const usage = await fetchKiroUsage(credential);
        displayUsage(usage, ctx);
      } catch (error) {
        ctx.ui.notify(`Failed to fetch usage: ${error instanceof Error ? error.message : String(error)}`, "error");
      }
    },
  });

  // Capture ctx for the custom TUI login component
  pi.on("session_start", async (_event, ctx) => {
    setExtensionContext(ctx);
  });
  pi.registerProvider("kiro", {
    baseUrl: "https://q.us-east-1.amazonaws.com/generateAssistantResponse",
    api: "kiro-api",
    models: kiroModels, // Static fallback, replaced by modifyModels after login
    oauth: {
      // Name reflects all supported auth methods: AWS Builder ID, Google, GitHub
      name: "Kiro (Builder ID / Google / GitHub)",
      login: loginKiro,
      refreshToken: refreshKiroToken,
      getApiKey: (cred: OAuthCredentials) => cred.access,
      modifyModels: (models: Model<Api>[], cred: OAuthCredentials) => {
        const apiRegion = resolveApiRegion((cred as KiroCredentials).region);
        
        // Try to use cached models from oauth.ts first
        if (modelsCache.has(apiRegion)) {
          const cached = modelsCache.get(apiRegion)!;
          // Merge with non-kiro models from the input
          const nonKiro = models.filter((m: Model<Api>) => m.provider !== "kiro");
          return [...nonKiro, ...cached];
        }
        
        // Fallback: filter static models by region
        const kiroOnly = models.filter((m: Model<Api>) => m.provider === "kiro");
        const nonKiro = models.filter((m: Model<Api>) => m.provider !== "kiro");
        const filtered = filterModelsByRegion(kiroOnly, apiRegion).map((m: Model<Api>) => ({
          ...m,
          baseUrl: `https://q.${apiRegion}.amazonaws.com/generateAssistantResponse`,
        }));
        
        // Cache for future use (in case API fetch was attempted elsewhere)
        modelsCache.set(apiRegion, filtered);
        return [...nonKiro, ...filtered];
      },
      fetchUsage: fetchKiroUsage,
      // biome-ignore lint/suspicious/noExplicitAny: fetchUsage is not part of OAuthProviderInterface but pi may call it
    } as any,
    streamSimple: streamKiro,
  });
}
