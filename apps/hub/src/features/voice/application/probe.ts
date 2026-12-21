/**
 * EPIC-P112 T112.144: Lebenszeichen-Sonde der Sprach-Dienste.
 * BUG-0214: `available:true` entsteht aus einer echten Probe, nie aus der Konfiguration —
 * kurz gecacht, damit ein toter Dienst nicht jedes Drücken bremst.
 */
import type { Clock, VoiceHttp } from "./ports.ts";

export interface ProbeDeps {
  http: VoiceHttp;
  clock: Clock;
}

export interface ProbeResult {
  ok: boolean;
  ageMs: number;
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
