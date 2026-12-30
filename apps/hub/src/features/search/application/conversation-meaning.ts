/**
 * Suche nach dem Sinn (ADR-0191): Wer „warmes Abendessen“ tippt, meint vielleicht das Gespräch über die Suppe. Das Hilfsmodell
 * des Hubs bekommt dafür die Liste der Gespräche in Stichworten und nennt Nummern. Es formuliert nichts, und gezeigt wird nur,
 * was die Nummern bezeichnen: Text aus den Gesprächen kann hier nichts auslösen.
 */
import type { ConversationIndex, IndexedConversation } from "./conversation-index.ts";
import { hintergrundAnfrage, type HelperModel } from "./ports.ts";

const SYSTEM = `Du findest in einer Liste von Chat-Gesprächen das, woran sich jemand erinnert. Er kennt oft nur ungefähr das Thema und benutzt andere Wörter als im Gespräch. Jede Zeile: Nummer. Titel | Fragen | wichtige Wörter.
Antworte NUR mit den Nummern der passenden Gespräche, das wahrscheinlichste zuerst, höchstens drei, durch Komma getrennt. Passt keines, antworte 0.`;

const TIMEOUT_MS = 8_000;
/** Mehr passt nicht in eine Anfrage, auf die jemand wartet; genommen werden die jüngsten. */
const MAX_LISTED = 120;
const MAX_PICKS = 3;
const QUESTIONS = 3;
const QUESTION_CHARS = 90;
const KEYWORDS = 14;

export class ConversationMeaning {
  private readonly index: ConversationIndex;
  private readonly model: HelperModel;
  /**
   * Stichworte je Gespräch, bis dort etwas dazukommt. Die Liste bleibt so bis zur ersten neuen Zeile wortgleich, und lokale
   * Engines lesen einen gleichen Anfang nicht noch einmal.
   */
  private readonly notes = new Map<string, { upTo: string; text: string }>();

  constructor(index: ConversationIndex, model: HelperModel) {
    this.index = index;
    this.model = model;
  }

  /** Die gemeinten Gespräche, das wahrscheinlichste zuerst; `null`, wenn das Modell nicht rechtzeitig antwortet. */
  async pick(query: string, signal: AbortSignal): Promise<string[] | null> {
    const listed = [...this.index.conversations()].filter((one) => one.lines.length > 0)
      .sort((a, b) => (a.lines[0]!.ts < b.lines[0]!.ts ? -1 : 1)).slice(-MAX_LISTED);
    if (listed.length === 0) return [];
    const list = listed.map((one, i) => `${i + 1}. ${this.note(one)}`).join("\n");
    const answer = await this.ask(`Gespräche:\n${list}\n\nGesucht: ${query}`, AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]));
    if (answer === null) return null;
    const picks = [...answer.matchAll(/\d+/g)].flatMap((hit) => listed[Number(hit[0]) - 1]?.id ?? []);
    return [...new Set(picks)].slice(0, MAX_PICKS);
  }

  private async ask(content: string, signal: AbortSignal): Promise<string | null> {
    const { url, model, apiKey, pforte } = this.model;
    const send = (extra: Record<string, unknown>): Promise<Response> =>
      this.model.fetch(`${url.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({ model, temperature: 0, max_tokens: 24, ...extra, messages: [{ role: "system", content: SYSTEM }, { role: "user", content }] }),
      });
    const late = new Promise<null>((done) => signal.addEventListener("abort", () => done(null), { once: true }));
    const run = hintergrundAnfrage(pforte, model, url, "gespraechssuche", "Gespräch nach Sinn finden", async () => {
      // Ein denkendes Modell verbraucht die paar Tokens sonst vor der ersten Zahl. Nicht jede Engine kennt das Feld.
      const first = await send({ reasoning_effort: "none" });
      const res = first.status === 400 ? await send({}) : first;
      if (!res.ok) return null;
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return body.choices?.[0]?.message?.content ?? null;
    }).catch(() => null);
    return Promise.race([run, late]);
  }

  private note(one: IndexedConversation): string {
    const upTo = `${one.title}\n${one.lastSeq}`;
    const known = this.notes.get(one.id);
    if (known?.upTo === upTo) return known.text;
    const questions = one.lines.filter((line) => line.role === "user").slice(0, QUESTIONS * 3)
      .map((line) => this.index.textOf(one.id, line).replace(/\s+/g, " ").trim()).filter((text) => text.length > 12)
      .slice(0, QUESTIONS).map((text) => text.slice(0, QUESTION_CHARS));
    const text = [one.title.replace(/\s+/g, " "), questions.join(" / "), this.index.typicalWords(one, KEYWORDS).join(", ")].join(" | ");
    this.notes.set(one.id, { upTo, text });
    return text;
  }
}
