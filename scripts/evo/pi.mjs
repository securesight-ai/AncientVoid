import { ids, baseURL, apiKey } from "./catalog.mjs";
export default function (pi) {
  pi.registerProvider("av-evo", {
    baseUrl: baseURL,
    apiKey,
    api: "openai-completions",
    models: ids.map((id) => ({
      id,
      name: "Evo " + id,
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 16384,
      maxTokens: 4096,
      compat: { supportsDeveloperRole: false, supportsStore: false },
    })),
  });
}
