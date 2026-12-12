/**
 * EPIC-P112 T112.37 — Feldkatalog und Ableitungen für den AiMetrics-Sampler.
 * Aus `sampler.ts` herausgezogen (N11 / max-lines).
 */

export interface FieldDef {
  key: string;
  label: string;
  unit: string;
  source: "gemeldet" | "sysfs" | "os" | "abgeleitet";
  family?: string;
  /** Zweiter Familienname desselben Werts (Versionen der Engine). */
  alias?: string;
  file?: string;
  derive?: (prev: Record<string, number>, cur: Record<string, number>, dtSec: number) => number | null;
}

export const MODEL_FIELDS: FieldDef[] = [
  // BUG-0278: aus Zählern, damit auch Anfragen zählen, die zwischen zwei Abfragen begannen und endeten.
  { key: "derived:decode_active", label: "Decode-Tempo (letzte Anfragen)", unit: "tokens/s", source: "abgeleitet", derive: (p, c) => perActiveSecond(p, c, "llamacpp:tokens_predicted_total", ["llamacpp:tokens_predicted_seconds_total", "llamacpp:predicted_tokens_seconds_total"]) },
  { key: "derived:prefill_active", label: "Prefill-Tempo (letzte Anfragen)", unit: "tokens/s", source: "abgeleitet", derive: (p, c) => perActiveSecond(p, c, "llamacpp:prompt_tokens_total", ["llamacpp:prompt_seconds_total"]) },
  { key: "derived:requests_per_min", label: "Anfragen je Minute", unit: "count", source: "abgeleitet", derive: (p, c, dt) => {
    const perSec = rate(p, c, dt, ["halogen:requests_total"]);
    return perSec === null ? null : perSec * 60;
  } },
  { key: "derived:tokens_per_s_total", label: "Tokens/s gesamt", unit: "tokens/s", source: "abgeleitet", derive: (p, c, dt) => rate(p, c, dt, ["llamacpp:prompt_tokens_total", "llamacpp:tokens_predicted_total"]) },
  { key: "derived:tokens_per_s_prefill", label: "Prefill tokens/s", unit: "tokens/s", source: "abgeleitet", derive: (p, c, dt) => rate(p, c, dt, ["llamacpp:prompt_tokens_total"]) },
  { key: "derived:tokens_per_s_decode", label: "Decode tokens/s", unit: "tokens/s", source: "abgeleitet", derive: (p, c, dt) => rate(p, c, dt, ["llamacpp:tokens_predicted_total"]) },
  { key: "derived:ttft_s_per_token", label: "Prefill-Zeit je Token", unit: "s/token", source: "abgeleitet", derive: (p, c, dt) => {
    const dTokens = (c["llamacpp:prompt_tokens_total"] ?? NaN) - (p["llamacpp:prompt_tokens_total"] ?? NaN);
    const dSeconds = (c["llamacpp:prompt_seconds_total"] ?? NaN) - (p["llamacpp:prompt_seconds_total"] ?? NaN);
    return dt > 0 && Number.isFinite(dTokens) && Number.isFinite(dSeconds) && dTokens > 0 ? dSeconds / dTokens : null;
  } },
  { key: "llamacpp:prompt_tokens_total", label: "Prompt-Tokens (kumuliert)", unit: "count", source: "gemeldet", family: "llamacpp:prompt_tokens_total" },
  { key: "llamacpp:prompt_seconds_total", label: "Prompt-Zeit (kumuliert)", unit: "s", source: "gemeldet", family: "llamacpp:prompt_seconds_total" },
  { key: "llamacpp:prompt_tokens_seconds", label: "Prefill- Durchschn. (gemeldet)", unit: "tokens/s", source: "gemeldet", family: "llamacpp:prompt_tokens_seconds" },
  { key: "llamacpp:tokens_predicted_total", label: "Generierte Tokens (kumuliert)", unit: "count", source: "gemeldet", family: "llamacpp:tokens_predicted_total" },
  { key: "llamacpp:predicted_tokens_seconds_total", label: "Decode-Zeit (kumuliert)", unit: "s", source: "gemeldet", family: "llamacpp:predicted_tokens_seconds_total", alias: "llamacpp:tokens_predicted_seconds_total" },
  { key: "llamacpp:predicted_tokens_seconds", label: "Decode- Durchschn. (gemeldet)", unit: "tokens/s", source: "gemeldet", family: "llamacpp:predicted_tokens_seconds" },
  { key: "llamacpp:requests_processing", label: "Queue: in Bearbeitung", unit: "count", source: "gemeldet", family: "llamacpp:requests_processing" },
  { key: "llamacpp:requests_deferred", label: "Queue: zurückgestellt", unit: "count", source: "gemeldet", family: "llamacpp:requests_deferred" },
  { key: "llamacpp:n_tokens_max", label: "Kontext high-water", unit: "tokens", source: "gemeldet", family: "llamacpp:n_tokens_max" },
  { key: "llamacpp:n_decode_total", label: "llama_decode-Aufrufe", unit: "count", source: "gemeldet", family: "llamacpp:n_decode_total" },
  { key: "llamacpp:n_busy_slots_per_decode", label: "Busy-Slots je decode", unit: "count", source: "gemeldet", family: "llamacpp:n_busy_slots_per_decode" },
  { key: "llamacpp:spec_decode_num_draft_tokens_total", label: "Spec-Decoding: draft tokens", unit: "count", source: "gemeldet", family: "llamacpp:spec_decode_num_draft_tokens_total" },
  { key: "llamacpp:spec_decode_num_accepted_tokens_total", label: "Spec-Decoding: accepted tokens", unit: "count", source: "gemeldet", family: "llamacpp:spec_decode_num_accepted_tokens_total" },
  { key: "llamacpp:spec_decode_num_drafts_total", label: "Spec-Decoding: drafts", unit: "count", source: "gemeldet", family: "llamacpp:spec_decode_num_drafts_total" },
  { key: "llamacpp:spec_decode_num_accepted_tokens_per_pos_total", label: "Spec-Decoding: accepted je Position (Summe)", unit: "count", source: "gemeldet", family: "llamacpp:spec_decode_num_accepted_tokens_per_pos_total" },
  // Halogen (peonist) — /health und optional Log (ADR-0078 Nachtrag).
  { key: "halogen:queued", label: "Halogen: Warteschlange", unit: "count", source: "gemeldet", family: "halogen:queued" },
  { key: "halogen:in_flight", label: "Halogen: in Bearbeitung", unit: "count", source: "gemeldet", family: "halogen:in_flight" },
  { key: "halogen:busy", label: "Halogen: busy", unit: "bool", source: "gemeldet", family: "halogen:busy" },
  { key: "halogen:busy_for_s", label: "Halogen: busy seit", unit: "s", source: "gemeldet", family: "halogen:busy_for_s" },
  { key: "halogen:slots", label: "Halogen: Slots", unit: "count", source: "gemeldet", family: "halogen:slots" },
  { key: "halogen:context", label: "Halogen: Kontext", unit: "tokens", source: "gemeldet", family: "halogen:context" },
  { key: "halogen:kv_pool_positions", label: "Halogen: KV-Pool", unit: "tokens", source: "gemeldet", family: "halogen:kv_pool_positions" },
  { key: "halogen:requests_total", label: "Halogen: Anfragen (kumuliert)", unit: "count", source: "gemeldet", family: "halogen:requests_total" },
  { key: "halogen:prompt_tokens_cached_total", label: "Halogen: Prompt-Tokens aus Cache", unit: "count", source: "gemeldet", family: "halogen:prompt_tokens_cached_total" },
  { key: "halogen:kv_pool_waiting_for_room", label: "Halogen: warten auf KV-Platz", unit: "count", source: "gemeldet", family: "halogen:kv_pool_waiting_for_room" },
  { key: "halogen:decode_tokens_per_s", label: "Halogen: Decode tokens/s", unit: "tokens/s", source: "gemeldet", family: "halogen:decode_tokens_per_s" },
  { key: "halogen:prefill_tokens_per_s", label: "Halogen: Prefill tokens/s", unit: "tokens/s", source: "gemeldet", family: "halogen:prefill_tokens_per_s" },
];

export const HOST_FIELDS: FieldDef[] = [
  { key: "os:load1", label: "Last Ø 1 min", unit: "load", source: "os" },
  { key: "os:load5", label: "Last Ø 5 min", unit: "load", source: "os" },
  { key: "os:load15", label: "Last Ø 15 min", unit: "load", source: "os" },
  { key: "derived:cpu_busy_percent", label: "CPU-Auslastung", unit: "%", source: "abgeleitet" },
  { key: "derived:mem_used_bytes", label: "RAM belegt", unit: "bytes", source: "abgeleitet" },
  { key: "os:mem_total_bytes", label: "RAM gesamt", unit: "bytes", source: "os" },
  { key: "sysfs:gpu_busy_percent", label: "GPU busy", unit: "%", source: "sysfs", file: "gpu_busy_percent" },
  { key: "sysfs:gpu_mem_busy_percent", label: "GPU memory busy", unit: "%", source: "sysfs", file: "mem_busy_percent" },
  { key: "sysfs:vram_used_bytes", label: "VRAM belegt", unit: "bytes", source: "sysfs", file: "mem_info_vram_used" },
  { key: "sysfs:vram_total_bytes", label: "VRAM gesamt", unit: "bytes", source: "sysfs", file: "mem_info_vram_total" },
  { key: "sysfs:gtt_used_bytes", label: "GTt belegt", unit: "bytes", source: "sysfs", file: "mem_info_gtt_used" },
  { key: "sysfs:gpu_temp_celsius", label: "GPU-Temperatur", unit: "°C", source: "sysfs" },
  { key: "sysfs:power_watts", label: "GPU-Leistung", unit: "W", source: "sysfs" },
  { key: "sysfs:package_power_watts", label: "CPU-Paket-Leistung", unit: "W", source: "sysfs" },
];

function rate(prev: Record<string, number>, cur: Record<string, number>, dtSec: number, families: string[]): number | null {
  if (dtSec <= 0) return null;
  let delta = 0;
  for (const family of families) {
    const p = prev[family];
    const c = cur[family];
    if (p === undefined || c === undefined) return null;
    if (c < p) return null; // Zähler sprang zurück: Engine neu gestartet, keine negative Rate
    delta += c - p;
  }
  return delta / dtSec;
}

/** Tempo während der Arbeit: Zuwachs je gerechneter Sekunde. Ohne Arbeit kein Wert, keine 0. */
function perActiveSecond(prev: Record<string, number>, cur: Record<string, number>, tokens: string, seconds: string[]): number | null {
  const family = seconds.find((f) => prev[f] !== undefined && cur[f] !== undefined);
  if (family === undefined) return null;
  const dTokens = (cur[tokens] ?? NaN) - (prev[tokens] ?? NaN);
  const dSeconds = cur[family]! - prev[family]!;
  return dTokens > 0 && dSeconds > 0 ? dTokens / dSeconds : null;
}

export function percentile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.ceil(q * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, idx))] ?? null;
}
