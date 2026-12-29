import type { TitleModelConfig } from "./ports.ts";
import { folgefragenAusText } from "../domain/folgefragen-zeilen.ts";
import { hintergrundAnfrage } from "./ask-title-model.ts";

/**
 * Plan Schritt 9: liefert eine Antwort keine Weiterfragen, darf der Hub **eine** kurze Zusatzanfrage
 * nachschieben — mit fester Antwortform nach dem Muster der Titelvergabe (`ask-title-model.ts`).
 * Die Anfrage geht durch die Inferenzpforte als Hintergrundarbeit, damit ein Menschenzug nie hinter
 * ihr anstehen muss (Vorrangregel). Frist kurz halten: die Antwort ist schon sichtbar, nur die
 * Buttons kommen nach.
 */
const SYSTEM = `Du ergaenzest eine beantwortete Anfrage mit kurzen Weiterfragen. Antworte NUR mit hoechstens drei Zeilen, jede Zeile genau eine Weiterfrage auf Deutsch, ohne Nummer, ohne Aufzaehlungszeichen, ohne Anfichrungszeichen, ohne Erklaerung.`;
const FRIST_MS = 4_000;

export async function askFolgefragenModell(
  cfg: TitleModelConfig,
  frage: string,
  antwort: string,
  fristMs: number = FRIST_MS,
): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), fristMs);
  try {
    const res = await hintergrundAnfrage(cfg.pforte, cfg.model, cfg.url, "folgefragen", "Weiterfragen ergaenzen", () =>
      cfg.fetch(`${cfg.url.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.3,
          max_tokens: 240,
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: `Anfrage:\n${frage.slice(0, 500)}\n\nAntwort:\n${antwort.slice(0, 1200)}` },
          ],
        }),
      }));
    if (!res.ok) return [];
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return folgefragenAusText(body.choices?.[0]?.message?.content ?? "");
  } catch {
    return []; // ohne Zusatzanfrage bleibt die Antwort, wie sie ist
  } finally {
    clearTimeout(timer);
  }
}
