/**
 * EPIC-P112 T112.144: Lebenszeichen-Sonde der Sprach-Dienste.
 * BUG-0214: `available:true` entsteht aus einer echten Probe, nie aus der Konfiguration —
 * kurz gecacht, damit ein toter Dienst nicht jedes Drücken bremst.
 */
import { sttHealthUrl } from "../domain/stt.ts";
import type { Clock, VoiceHttp } from "./ports.ts";

export interface ProbeDeps {
  http: VoiceHttp;
  clock: Clock;
}

export interface ProbeResult {
  ok: boolean;
  ageMs: number;
}

/** STT: festes Ziel; jede Antwort des `/health`-Pfads zählt. */
export function makeSttProbe(cfg: { url: string } & ProbeDeps, ttlMs = 4_000, timeoutMs = 1_200): () => Promise<ProbeResult> {
  const target = sttHealthUrl(cfg.url);
  let cache: { at: number; ok: boolean } | null = null;
  let inflight: Promise<ProbeResult> | null = null;
  return async (): Promise<ProbeResult> => {
    const now = cfg.clock.nowMs();
    if (cache && now - cache.at < ttlMs) return { ok: cache.ok, ageMs: now - cache.at };
    if (inflight) return inflight;
    inflight = (async () => {
      let ok = true;
      if (target) {
        try {
          await cfg.http(target, { signal: AbortSignal.timeout(timeoutMs) });
        } catch {
          ok = false; // kein Aufbau, keine Antwort: die Erkennung ist nicht da
        }
      }
      const at = cfg.clock.nowMs();
      cache = { at, ok };
      inflight = null;
      return { ok, ageMs: 0 };
    })();
    return inflight;
  };
}

interface TtsProbeResult extends ProbeResult {
  configured: boolean;
}

export interface TtsProbe {
  check(): Promise<TtsProbeResult>;
  invalidate(): void;
}

/** TTS: der Cache gilt je URL — die Einstellung wechselt zur Laufzeit (SettingsStore, kein Restart). */
export function makeTtsProbe(getUrl: () => string | undefined, deps: ProbeDeps, ttlMs = 4_000, timeoutMs = 1_200): TtsProbe {
  let cache: { at: number; ok: boolean; url: string } | null = null;
  let inflight: Promise<TtsProbeResult> | null = null;
  const check = async (): Promise<TtsProbeResult> => {
    const url = getUrl();
    if (!url) {
      cache = null;
      return { ok: false, ageMs: 0, configured: false };
    }
    const now = deps.clock.nowMs();
    if (cache && cache.url === url && now - cache.at < ttlMs) return { ok: cache.ok, ageMs: now - cache.at, configured: true };
    if (inflight) return inflight;
    inflight = (async () => {
      let ok = true;
      try {
        await deps.http(url, { method: "GET", signal: AbortSignal.timeout(timeoutMs) });
      } catch {
        ok = false; // kein Aufbau, keine Antwort: auch ein 405 wäre ein Lebenszeichen
      }
      cache = { at: deps.clock.nowMs(), ok, url };
      inflight = null;
      return { ok, ageMs: 0, configured: true };
    })();
    return inflight;
  };
  return { check, invalidate: () => { cache = null; } };
}
