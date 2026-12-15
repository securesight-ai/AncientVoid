

export const strataBody = {
  engine: { model: "Qwen3.8-Flash", version: "0.9", max_context: 262144, kv_resident: true, expert_cache_mib: 1200, kv: "int8", expert_slots: 10116, experts: 24576, arena_mib: 47962, batch_slots: 2, drafting: "mtp", spec: 6, pcie_frac: "0.15", pool_workers: 15, prefill_cap: 32768, conversation_cache_mib: 8192 }, // pcie_frac real als Text gemeldet
  live: { state: "generating", phase: "writing", tok_s: 49.6, prefill_tok_s_mean: 78.7, queued: 1, generated: 414, prompt_total: 71000, prompt_read: 102, reused: 70898, elapsed_s: 8.3, parallel: 2, waiting: 1, admitting: 0, slots: [{ slot: 0, held_tokens: 171339 }, { slot: 1, held_tokens: 175806 }] },
  totals: { requests: 120, prompt_tokens: 900000, reused: 810000, output_tokens: 150000, prompt_ms: 500000, decode_ms: 3000000, drafts_offered: 90000, drafts_accepted: 54000 },
  hardware: { gpu_util: 0.87, gpu_temp: 68, gpu_mem_used: 30_000_000_000, gpu_mem_total: 34_000_000_000, gpu_power: 250, gpu_power_limit: 300, gpu_pcie_gen: 4, gpu_pcie_width: 16, gpu_pcie_gen_max: 5, gpu_pcie_width_max: 16, gpu_pcie_own_gen: 4, gpu_pcie_path: "4/5", cpu: 55.7, disk_read_mb: 0, disk_write_mb: 0.99 },
  hardware_static: { gpu_name: "RX 7900 XTX", cpu_name: "Threadripper PRO 5955WX", cores: 16 },
  conversation_cache: { bytes: 1000, evictions: 3, budget_mib: 8000, parked: 4, restores: 2, refused_total: 1 },
  history: { tok_s: [40, 42, 44], prefill_tok_s_mean: [70, 74], ram_used: [60_000_000_000, 61_000_000_000] },
  requests: [
    { id: "r1", prompt_tokens: 71000, reused: 70898, prompt_read: 102, output_tokens: 414, prompt_ms: 1296, decode_ms: 8346, first_engine_token_s: 1.4, finish: "stop", hit_rate: 0.98, duration_s: 9.7 },
    { id: "r2", prompt_tokens: 5000, reused: 4000, output_tokens: 200, prompt_ms: 1000, decode_ms: 4000, first_engine_token_s: 1.1, finish: "stop", hit_rate: 0.8 },
  ],
};

export const llm1 = `# TYPE llamacpp:prompt_tokens_total counter
llamacpp:prompt_tokens_total 1000
# TYPE llamacpp:prompt_tokens_cached_total counter
llamacpp:prompt_tokens_cached_total 400
# TYPE llamacpp:prompt_seconds_total counter
llamacpp:prompt_seconds_total 2
# TYPE llamacpp:tokens_predicted_total counter
llamacpp:tokens_predicted_total 500
# TYPE llamacpp:tokens_predicted_seconds_total counter
llamacpp:tokens_predicted_seconds_total 10
# TYPE llamacpp:predicted_tokens_seconds gauge
llamacpp:predicted_tokens_seconds 55.5
# TYPE llamacpp:requests_deferred gauge
llamacpp:requests_deferred 3
`;

export const llm2 = llm1
  .replace("llamacpp:prompt_tokens_total 1000", "llamacpp:prompt_tokens_total 1600")
  .replace("llamacpp:prompt_tokens_cached_total 400", "llamacpp:prompt_tokens_cached_total 420")
  .replace("llamacpp:prompt_seconds_total 2", "llamacpp:prompt_seconds_total 2.5")
  .replace("llamacpp:tokens_predicted_total 500", "llamacpp:tokens_predicted_total 700")
  .replace("llamacpp:tokens_predicted_seconds_total 10", "llamacpp:tokens_predicted_seconds_total 12.5");

export function storeDeps() {
  const dateien = new Map<string, string>();
  return {
    dateien,
    deps: {
      readFile: async (p: string) => dateien.get(p) ?? null,
      appendFile: async (p: string, d: string) => {
        dateien.set(p, (dateien.get(p) ?? "") + d);
      },
      now: () => new Date("2026-11-21T12:00:00.000Z"),
    },
  };
}

export const rekord = (id: string, at: string, read: number, prefillTokS: number, quelle = "strata") => ({
  id,
  source: quelle,
  at,
  prompt: read + 10,
  reused: 10,
  read,
  output: 100,
  prefillTokS,
  decodeTokS: 50,
  ttftS: 1,
  prefillS: read / prefillTokS,
  decodeS: 2,
  finish: "stop",
});

export function attrappen() {
  const quelle = storeDeps();
  const texte: Record<string, string> = {
    "http://strata/metrics": JSON.stringify(strataBody),
    "http://halo/metrics": `${llm1}# TYPE halogen:requests_total counter\nhalogen:requests_total 40\n`,
    "http://halo/health": JSON.stringify({ model: "Qwen3.8", queued: 1 }),
    "http://halo/cache": JSON.stringify({ hit_rate: 0.8 }),
    "http://tot/elsewhere": "",
  };
  quelle.dateien.set("/tmp/key", "geheim\n");
  return {
    dateien: quelle.dateien,
    deps: {
      readFile: quelle.deps.readFile,
      appendFile: quelle.deps.appendFile,
      now: quelle.deps.now,
      logger: { info() {}, warn() {}, error() {} },
      httpGet: async (url: string) => ({
        status: texte[url] == null ? 404 : 200,
        ok: texte[url] != null,
        text: async () => texte[url] ?? "",
      }),
    },
  };
}
