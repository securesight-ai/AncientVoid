import { entry, ids, baseURL, apiKey } from "./catalog.mjs";
export default function (pi) {
  pi.registerProvider("av-evo", {
    baseUrl: baseURL,
    apiKey,
    api: "openai-completions",
    models: ids.map((id) => {
      const model = entry(id);
      return {
        id,
        name: "Evo " + id,
        // Nur Halogen trennt sein Denken ab (reasoning_content).
        reasoning: model.reasoning ?? false,
        input: ["text"],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: model.context,
        maxTokens: model.maxTokens ?? 4096,
        compat: { supportsDeveloperRole: false, supportsStore: false },
      };
    }),
  });
}
