// Feature 1: Extension Registration
//
// Entry point that wires all features together via pi.registerProvider().

import type { Api, Model, OAuthCredentials } from "@mariozechner/pi-ai";
import type { ExtensionAPI, RegisteredCommand } from "@mariozechner/pi-coding-agent";
import { getKiroCliCredentials } from "./kiro-cli.js";
import { setExtensionContext } from "./login-ui.js";
import { filterModelsByRegion, kiroModels, mapKiroModel, resolveApiRegion } from "./models.js";
import type { KiroCredentials } from "./oauth.js";
import { loginKiro, modelsCache, refreshKiroToken } from "./oauth.js";
import { streamKiro } from "./stream.js";
import { fetchKiroUsage } from "./usage.js";;

export default function (pi: ExtensionAPI) {
  // Register kiro-usage command
  pi.on("register_commands", () => {
    const command: RegisteredCommand = {
      name: "kiro-usage",
      sourceInfo: { path: import.meta.url, kind: "extension" },
      description: "Display Kiro account usage information",
      handler: async (_args, ctx) => {
        const credentials = await ctx.runtime.getProviderCredentials?.("kiro");
        if (!credentials) {
          ctx.ui.notify("Not logged in to Kiro. Run /login first.", "warning");
          return;
        }

        try {
          const usage = await fetchKiroUsage(credentials);
          displayUsage(usage, ctx);
        } catch (error) {
          ctx.ui.notify(`Failed to fetch usage: ${error instanceof Error ? error.message : String(error)}`, "error");
        }
      },
    };
    pi.registerCommand("kiro-usage", command);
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
      getCliCredentials: getKiroCliCredentials,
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
      // biome-ignore lint/suspicious/noExplicitAny: ProviderConfig.oauth doesn't include getCliCredentials but OAuthProviderInterface does
    } as any,
    streamSimple: streamKiro,
  });
}
