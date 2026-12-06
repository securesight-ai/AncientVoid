import type { InferenzPforte, TitleModelConfig } from "./application/ports.ts";
import { cleanModelTitle } from "./domain/session-title.ts";

export { cleanModelTitle } from "./domain/session-title.ts";

/**
 * EPIC-P15 T15.5: a short title from the model — only from the person's first
 * words and the start of the first answer, cut short. Nothing else leaves the hub.
 * I/O (fetch) bleibt außerhalb der Domain (T101.18).
 */
const SYSTEM = `Du vergibst Titel für Coding-Sessions in einer Übersicht. Antworte NUR mit dem Titel: 3 bis 7 Wörter, auf Deutsch, ohne Anführungszeichen, ohne Satzzeichen am Ende, ohne Präfix wie "Titel:". Nenne das Ziel der Session, keine Höflichkeitsfloskeln.`;

/**
 * EPIC-P106 T106.4: Hintergrundanfrage durch die Modell-Pforte — Technik, aus inference
 * kopiert (ADR-0146: Technik wird je Nutzer kopiert), damit sessions inference nicht importiert.
 */
function hintergrundAnfrage<T>(pforte: InferenzPforte | undefined, modell: string | undefined, url: string, inhaber: string, warum: string, fn: () => Promise<T>): Promise<T> {
  if (!pforte) return fn();
  const endpoint = modell != null && pforte.schluessel(modell) != null ? modell : url;
  return pforte.durchlassen({ endpoint, inhaber, priorität: "hintergrund", warum, promptToken: null, maxToken: null }, fn);
}

export async function askTitleModel(cfg: TitleModelConfig, prompt: string, answer: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs ?? 15_000);
  try {
    const res = await hintergrundAnfrage(cfg.pforte, cfg.model, cfg.url, "titel", "Sitzungstitel", () =>
      (cfg.fetch ?? fetch)(`${cfg.url.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.2,
          max_tokens: 200,
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: `Auftrag:\n${prompt.slice(0, 500)}\n\nAnfang der Antwort:\n${answer.slice(0, 300)}` },
          ],
        }),
      }));
    if (!res.ok) return null;
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return cleanModelTitle(body.choices?.[0]?.message?.content ?? "");
  } catch {
    return null; // der Titel aus dem Prompt bleibt
  } finally {
    clearTimeout(timer);
  }
}
