// Pi-Erweiterung für Messläufe: ein Modell hinter einer beliebigen OpenAI-kompatiblen URL.
// BENCH_BASE_URL, BENCH_MODEL, BENCH_CONTEXT (Standard 16384), BENCH_KEY (Standard "x").
export default function (pi) {
  pi.registerProvider("bench", {
    baseUrl: process.env.BENCH_BASE_URL,
    apiKey: process.env.BENCH_KEY ?? "x",
    api: "openai-completions",
    models: [
      {
        id: process.env.BENCH_MODEL,
        name: "Bench " + process.env.BENCH_MODEL,
        reasoning: true,
        // xhigh und max bietet pi nur an, wenn die Stufe hier einem String zugeordnet ist (sonst Klemmung auf high).
        thinkingLevelMap: { xhigh: "xhigh", max: "max" },
        input: ["text"],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: Number(process.env.BENCH_CONTEXT ?? 16384),
        maxTokens: Number(process.env.BENCH_MAXTOK ?? 4096),
        compat: { supportsDeveloperRole: false, supportsStore: false },
      },
    ],
  });
}
