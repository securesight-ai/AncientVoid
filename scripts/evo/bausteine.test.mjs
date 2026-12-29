import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { expect, test } from "vitest";
import { liesMetriken, metrikForm, tempoAus } from "./metriken.mjs";
import { antwortZeile, stromzaehler } from "./stromzaehler.mjs";

// EPIC-P131 T131.5 (ADR-0184 §6, AC-P131-4/-5/-7/-21): die zwei reinen Bausteine des Pools. Das Fixture
// ist die am 29.12.2026 um 12:30 UTC aufgenommene Exposition von loom-serve (Muse, während einer
// laufenden Antwort), ohne Histogramm-Buckets; Secret-Scan ohne Treffer.
const fixture = readFileSync(new URL("./fixtures/loom-serve-metrics.txt", import.meta.url), "utf8");

test("Metrik-Leser: die gekürzten Werte der echten Exposition (Muse, 29.12.2026)", () => {
  const m = liesMetriken(fixture);
  expect(m.zaehler).toEqual({ anfragen: 19, abgeschlossen: 18, abgelehnt: 0, fehlgeschlagen: 0, eingabeToken: 122_035, ausgabeToken: 6_996 });
  expect(m.live).toEqual({ aktiv: 1, alterAktivS: 11.2133154, wartende: 0, phase: "execute" });
  expect(m.histogramm).toEqual({ erstesS: { anzahl: 18, summeS: 257.213021 }, dauerS: { anzahl: 18, summeS: 412.887703 } });
  expect(m.kv).toEqual({ residentToken: 52_608, kapazitaetToken: 65_536 });
  expect(m.zaehlerVerfuegbar).toBe(true);
});

test("Metrik-Leser: keine Exposition ist null, eine leere Zeile bleibt null — nie 0", () => {
  expect(liesMetriken("<html>502</html>")).toBeNull();
  expect(liesMetriken("")).toBeNull();
  const leer = liesMetriken("loom_serve_model_active_requests{model=\"x\"} 0\n");
  expect(leer.live.aktiv).toBe(0);
  expect(leer.live.phase).toBeNull();
  expect(leer.zaehler.ausgabeToken).toBeNull();
  expect(liesMetriken("loom_serve_model_phase{model=\"x\",phase=\"idle\"} 1\n").live.phase).toBe("idle");
  expect(metrikForm(fixture)).toBe("prometheus");
  expect(metrikForm("")).toBe("leer");
  expect(metrikForm("<html>502</html>")).toBe("text");
});

test("Echtzeit-Tempo: Δ Token durch Δ Zeit, erst ab 0,3 s, still nach zwei Sekenden (AC-P131-21)", () => {
  const base = { at: 1_000, zaehler: { ausgabeToken: 1_000 }, live: { aktiv: 1 } };
  expect(tempoAus(null, base)).toBeNull();
  expect(tempoAus(base, { ...base, at: 1_100, zaehler: { ausgabeToken: 1_005 } })).toBeNull();
  expect(tempoAus(base, { ...base, at: 2_000, zaehler: { ausgabeToken: 1_052 } })).toBe(52);
  expect(tempoAus(base, { ...base, at: 2_000, zaehler: { ausgabeToken: 1_052 }, live: { aktiv: 0 } })).toBeNull();
  expect(tempoAus({ ...base, live: { aktiv: 0 } }, { ...base, at: 2_000, zaehler: { ausgabeToken: 1_100 } })).toBeNull();
  // Zähler stand (Engine neu gestartet): kein negativer Wert, kein Sprung — null.
  expect(tempoAus(base, { ...base, at: 2_000, zaehler: { ausgabeToken: 3 } })).toBeNull();
});

test("Stromzähler: Zeit bis zum ersten Stück, Stücke, usage und Schluss — ohne zu ändern", () => {
  let ms = 10_000;
  const jetzt = () => ms;
  const z = stromzaehler({ jetzt });
  const stuecke = [
    'data: {"choices":[{"index":0,"delta":{"role":"assistant"},"finish_reason":null}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{"content":""},"finish_reason":null}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{"content":"Hal"},"finish_reason":null}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{"reasoning_content":"denke"},"finish_reason":null}]}\n\n',
  ];
  const vor = stuecke.join("");
  for (const s of stuecke) {
    ms += 100;
    z.text(s);
  }
  expect(z.z.stuecke).toBe(2, "leere Stücke und die Rolle zählen nicht; Text und Denken je eins");
  expect(z.z.tFirst).toBe(10_300, "erstes Stück: nach Rolle und leerem Stück, bei „Hal“");
  ms += 100;
  z.text('data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"c","function":{"name":"bash","arguments":"{}"}}]},"finish_reason":null}]}\n\n');
  expect(z.z.stuecke).toBe(3);
  z.text('data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n');
  z.text('data: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":48}}\n\n');
  z.text("data: [DONE]\n\n");
  ms += 100;
  z.ende("abgebrochen");
  expect(z.z.finish).toBe("stop", "der Schluss des Stroms gilt, nicht der des Endes");
  expect(z.z.schluss).toBe(true);
  expect(z.z.eingabeToken).toBe(120);
  expect(z.z.ausgabeToken).toBe(48);
  expect(stuecke.join("")).toBe(vor, "der Strom ist unverändert");
  expect(antwortZeile(z.z, "a1")).toEqual({ id: "a1", at: new Date(ms).toISOString(), dauerS: 0.6, erstesNachS: 0.3, stuecke: 3, eingabeToken: 120, ausgabeToken: 48, finish: "stop" });
});

test("Stromzähler: Antwort ohne Schluss heißt abgebrochen; ein Körper ohne Strom zählt einmal", () => {
  let ms = 0;
  const jetzt = () => ms++;
  const z = stromzaehler({ jetzt });
  z.text('data: {"choices":[{"index":0,"delta":{"content":"Stück"},"finish_reason":null}]}\n\n');
  z.ende("abgebrochen");
  expect(z.z.finish).toBe("abgebrochen");
  expect(z.z.stuecke).toBe(1);
  const k = stromzaehler({ jetzt });
  k.koerper(JSON.stringify({ choices: [{ message: { role: "assistant", content: "ganz" }, finish_reason: "length" }], usage: { prompt_tokens: 5, completion_tokens: 2 } }));
  k.ende("stop");
  expect(k.z.stuecke).toBe(1);
  expect(k.z.finish).toBe("length");
  expect(k.z.ausgabeToken).toBe(2);
});

test("Stromzähler: kostet einen Bruchteil eines Stücks (AC-P131-7)", () => {
  const zeile = 'data: {"choices":[{"index":0,"delta":{"content":"Ein Stück Text von etwa vierzig Zeichen Länge"},"finish_reason":null}]}\n\n';
  const n = 20_000;
  // Aufwärmen, dann messen.
  for (let i = 0; i < 2_000; i++) stromzaehler().text(zeile);
  const z = stromzaehler();
  const mit0 = performance.now();
  for (let i = 0; i < n; i++) z.text(zeile);
  const mit = performance.now() - mit0;
  // Ein Stück kommt bei 50 tok/s alle 20 ms, bei 500 tok/s alle 2 ms. Der Zähler darf höchstens 10 µs je
  // Stück kosten (5 % von 2 ms × 4) — ein zweiter Parser oder ein Puffer läge um Zehnerpotenzen darüber.
  // Die Zahl ist eine Obergrenze, keine Messlatte an die Maschinenruhe (sim/P0025); der Messwert steht in der Ausgabe.
  const jeStueckUs = (mit / n) * 1000;
  console.log(`Stromzähler: ${jeStueckUs.toFixed(2)} µs je Stück (${n} Stücke, ${mit.toFixed(0)} ms)`);
  expect(jeStueckUs).toBeLessThan(10);
  expect(z.z.stuecke).toBe(n);
});
