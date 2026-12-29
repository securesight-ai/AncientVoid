// Der Metrik-Leser (EPIC-P131 T131.5, ADR-0184 §6): liest aus der Prometheus-Exposition von loom-serve
// (`loom_serve_model_*`, Sonde vom 29.12.2026) nur die Werte, die die Tafel trägt. Die volle Exposition
// hat 35 KB je Modell — die Tafel braucht ein Hundertstel davon (K5). Rein: Text rein, Zahlen raus;
// `null`, wo die Engine nichts meldet (ADR-0023). Stufe 1 der Stufenleiter.

const ZÄHLER = {
  anfragen: "requests_total",
  abgeschlossen: "completed_total",
  abgelehnt: "rejected_total",
  fehlgeschlagen: "failed_total",
  eingabeToken: "input_tokens_total",
  ausgabeToken: "output_tokens_total",
};
const GAUGES = {
  aktiv: "active_requests",
  alterAktivS: "oldest_active_age_seconds",
  wartende: "queued_requests",
};
const BEOBACHTUNGEN = { residentToken: "pool_resident", kapazitaetToken: "pool_capacity" };

const zahl = (v) => (Number.isFinite(v) ? v : null);

/** Wert einer Familie ohne weiteres Label (die Modellzeilen tragen `model`, `kind`, `incarnation`). */
function wert(text, familie) {
  const m = new RegExp(`^loom_serve_model_${familie}\\{[^}]*\\} (\\S+)$`, "m").exec(text);
  return m ? zahl(Number(m[1])) : null;
}

/** Label `phase` der Zeile, die gerade 1 ist (`idle`, `execute`, …). */
function phase(text) {
  for (const m of text.matchAll(/^loom_serve_model_phase\{[^}]*phase="([^"]+)"[^}]*\} (\S+)$/gm)) if (Number(m[2]) === 1) return m[1];
  return null;
}

/** Summe über alle Ausgänge (`outcome="completed"` …) — Dauer und Zeit bis zur ersten Ausgabe je Antwort. */
function histogramm(text, name) {
  let anzahl = null;
  let summe = null;
  for (const m of text.matchAll(new RegExp(`^loom_serve_model_${name}_(count|sum)\\{[^}]*\\} (\\S+)$`, "gm"))) {
    const v = Number(m[2]);
    if (!Number.isFinite(v)) continue;
    if (m[1] === "count") anzahl = (anzahl ?? 0) + v;
    else summe = (summe ?? 0) + v;
  }
  return anzahl == null && summe == null ? null : { anzahl, summeS: summe };
}

function beobachtung(text, feld) {
  const m = new RegExp(`^loom_serve_model_observation\\{[^}]*field="${feld}"[^}]*\\} (\\S+)$`, "m").exec(text);
  return m ? zahl(Number(m[1])) : null;
}

/** Die gekürzten Werte einer Exposition; `null`, wenn sie keine `loom_serve_model_*`-Zeile trägt. */
export function liesMetriken(text) {
  if (typeof text !== "string" || !/^loom_serve_model_/m.test(text)) return null;
  const zaehler = {};
  for (const [key, name] of Object.entries(ZÄHLER)) zaehler[key] = wert(text, name);
  const live = {};
  for (const [key, name] of Object.entries(GAUGES)) live[key] = wert(text, name);
  live.phase = phase(text);
  const kv = {};
  for (const [key, name] of Object.entries(BEOBACHTUNGEN)) kv[key] = beobachtung(text, name);
  return {
    zaehler,
    live,
    histogramm: {
      erstesS: histogramm(text, "first_output_seconds"),
      dauerS: histogramm(text, "request_duration_seconds"),
    },
    kv,
    zaehlerVerfuegbar: wert(text, "server_counters_available") !== 0,
  };
}

/**
 * Echtzeit-Tempo aus zwei Lesungen: Δ Ausgabe-Token durch Δ Zeit. Erst ab 0,3 s Abstand — zwei
 * Lesungen dicht nacheinander ergeben sonst Sprünge; steht die Engine still (`aktiv` 0), ist die Rate
 * nach zwei Sekenden wieder `null`, statt einen alten Wert zu halten.
 */
export function tempoAus(prev, now) {
  if (!now || now.live?.aktiv === 0) return null;
  if (!prev || prev.live?.aktiv === 0) return null;
  const dt = (now.at - prev.at) / 1000;
  const d = (now.zaehler?.ausgabeToken ?? null) - (prev.zaehler?.ausgabeToken ?? null);
  return dt >= 0.3 && d >= 0 && now.zaehler?.ausgabeToken != null && prev.zaehler?.ausgabeToken != null ? Math.round((d / dt) * 10) / 10 : null;
}

/** Form der Exposition für die Sonde: Prometheus, Text oder nichts. */
export function metrikForm(text) {
  if (typeof text !== "string" || text.trim() === "") return "leer";
  return /^loom_serve_[a-z_]+(\{[^}]*\})? \S+$/m.test(text) || /^# TYPE /m.test(text) ? "prometheus" : "text";
}
