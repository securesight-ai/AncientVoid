/**
 * Gesprächssuche (ADR-0191): von dem, was jemandem noch einfällt, zum richtigen Gespräch.
 *
 * Gewertet wird das Gespräch, nicht die Zeile: Die Wörter dürfen über mehrere Nachrichten verteilt sein. Vorn steht, was die
 * seltenen Wörter der Anfrage trägt, möglichst dicht beieinander. Jedes Wort darf in anderer Form stehen, Teil eines
 * längeren Wortes oder vertippt sein; verglichen wird nur mit Wörtern, die in den eigenen Gesprächen vorkommen.
 */
import type { ConversationHit } from "@ancientvoid/contracts";
import { queryWords, stemOf, wordsOf } from "../domain/words.ts";
import type { ConversationIndex, IndexedConversation, IndexedMessage } from "./conversation-index.ts";
import { markedSnippet } from "./conversation-snippet.ts";
import { editDistance } from "./fts-query.ts";

/** Wie sicher eine Wortform zum gesuchten Wort gehört. */
const SAME = 1;
const SAME_STEM = 0.92;
const STARTS_WITH = 0.8;
const INSIDE = 0.6;
/** Steht das Wort selbst auch da, zählen seine Zusammensetzungen nur noch wenig: „Tempo“ meint selten „temporär“. */
const BESIDES_SAME = 0.6;
/** Je Buchstabe Abstand. */
const TYPO = [1, 0.75, 0.5] as const;
/** „Session“, „Frage“: Reden über Gespräche. Entscheidet nur zwischen sonst gleich guten Stellen. */
const HINT = 0.3;

const MAX_RESULTS = 20;
/** Mehr macht die schmale Leiste unübersichtlich; `count` nennt alle. */
const MAX_SPOTS = 2;
/** So viel der Anfrage muss ein Gespräch tragen, gemessen am Gewicht der Wörter. */
const MIN_COVERAGE = 0.5;
/** Darunter gilt ein Fund als „könnte passen“. */
const SURE_COVERAGE = 0.8;

export interface FoundConversations {
  query: string;
  corrected: string[];
  results: ConversationHit[];
}

interface Term {
  /** Wortform (Nummer im Index) → Sicherheit. */
  forms: Map<number, number>;
  /** Gefunden nur über ein ähnlich geschriebenes Wort. */
  corrected: string | null;
  weight: number;
  hint: boolean;
}

export interface ConversationQuery {
  q: string;
  /** Zeitraum der Nachrichten, ISO, `to` ausschließlich. */
  from: string | null;
  to: string | null;
}

const add = (forms: Map<number, number>, id: number, weight: number): void => {
  if ((forms.get(id) ?? 0) < weight) forms.set(id, weight);
};

/** Welche Wörter der Gespräche passen zu diesem Suchwort? */
function direct(index: ConversationIndex, term: string, open: boolean): Map<number, number> {
  const forms = new Map<number, number>();
  const stem = stemOf(term);
  const number = /^\d+$/.test(term);
  for (let id = 0; id < index.forms.length; id += 1) {
    const form = index.forms[id]!;
    if (form === term) add(forms, id, SAME);
    else if (number) continue;
    else if (index.stems[id] === stem) add(forms, id, SAME_STEM);
    else if (form.startsWith(term) && (open || term.length >= 3)) add(forms, id, STARTS_WITH);
    // „Lampe“ in „Gartenlampe“: kurze Stücke nur am Rand, sonst steckt „rat“ in „beraten“.
    else if (stem.length >= 6 ? form.includes(stem) : stem.length >= 4 && (form.endsWith(term) || form.startsWith(stem))) add(forms, id, INSIDE);
  }
  if (![...forms.values()].some((weight) => weight >= SAME_STEM)) return forms;
  // „KI“ steht selbst da: Dann sind „Kilo“ und „Kiste“ Zufall.
  return new Map([...forms].flatMap(([id, weight]) => (weight >= SAME_STEM ? [[id, weight] as const] : term.length < 4 ? [] : [[id, weight * BESIDES_SAME] as const])));
}

/** Ähnlich geschriebene Wörter, die nächsten zuerst. Kurze Wörter raten nicht. */
function similar(index: ConversationIndex, term: string): { id: number; distance: number }[] {
  if (term.length < 5 || /\d/.test(term)) return [];
  const max = term.length >= 8 ? 2 : 1;
  const found: { id: number; distance: number }[] = [];
  for (let id = 0; id < index.forms.length; id += 1) {
    const form = index.forms[id]!;
    if (form.length < 4 || Math.abs(form.length - term.length) > max) continue;
    const distance = swapped(term, form) ? 1 : editDistance(term, form, max);
    if (distance <= max) found.push({ id, distance });
  }
  const best = Math.min(...found.map((one) => one.distance));
  return found.filter((one) => one.distance === best);
}

/** Zwei vertauschte Nachbarn („dokumnete“) sind ein Vertipper, nicht zwei. */
function swapped(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

/** Wie gut eine Nachricht oder ein Titel das Suchwort trägt; 0 = gar nicht. */
function bestIn(forms: ReadonlySet<number>, wanted: ReadonlyMap<number, number>): number {
  let best = 0;
  if (wanted.size < forms.size) {
    for (const [id, weight] of wanted) if (weight > best && forms.has(id)) best = weight;
  } else for (const id of forms) best = Math.max(best, wanted.get(id) ?? 0);
  return best;
}

/** Ein Gespräch mit dem, was die Anfrage darin trifft; je Suchwort eine Sicherheit, in der Reihenfolge der Suchwörter. */
interface Candidate {
  conversation: IndexedConversation;
  title: number[];
  lines: { line: IndexedMessage; weights: number[] }[];
}

export class ConversationSearch {
  private readonly index: ConversationIndex;
  constructor(index: ConversationIndex) {
    this.index = index;
  }

  search(query: ConversationQuery): FoundConversations {
    const { terms: words, hints, open } = queryWords(query.q);
    const inRange = (message: IndexedMessage): boolean => (query.from === null || message.ts >= query.from) && (query.to === null || message.ts < query.to);
    const answer = (results: ConversationHit[], corrected: string[] = []): FoundConversations => ({ query: query.q.trim(), corrected, results });
    if (words.length === 0) return answer(query.from || query.to ? this.period(inRange) : []);

    const terms = words.map((word, i) => this.term(word, open && i === words.length - 1));
    const all = [...terms, ...hints.map((word): Term => ({ forms: direct(this.index, word, false), corrected: null, weight: 0, hint: true }))];
    const { candidates, searched } = this.candidates(all, inRange);
    // Ein Wort, das überall steht, sagt wenig. Eines, das nirgends steht, zählt voll und drückt alle.
    for (const [i, term] of all.entries()) {
      const holding = candidates.filter((one) => one.title[i]! > 0 || one.lines.some((line) => line.weights[i]! > 0)).length;
      term.weight = Math.log(1 + (searched + 1) / (holding + 0.5)) * (term.hint ? HINT : 1);
    }
    const asked = terms.reduce((sum, term) => sum + term.weight, 0);
    const found = candidates.flatMap((one) => rate(one, all, asked) ?? []).sort((a, b) => Number(b.sure) - Number(a.sure) || b.score - a.score);
    // Neben klaren Treffern stört ein schwacher nur; ohne sie hilft er weiter.
    const best = found[0]?.score ?? 0;
    const shown = found.filter((one) => one.score >= best * (one.sure ? 0.12 : 0.3)).slice(0, MAX_RESULTS);
    const marks = new Set(terms.flatMap((term) => [...term.forms.keys()].map((id) => this.index.forms[id]!)));
    return answer(
      shown.map((one) => this.hit(one.conversation, one.spots, { sure: one.sure, count: one.count, marks })),
      [...new Set(terms.flatMap((term) => (term.corrected ? this.spelled(term.corrected, shown) : [])))],
    );
  }

  /** Ein Wort aus dem Index so, wie es im Gespräch steht: „Kurbelwellenträger“ statt „kurbelwellentrager“. */
  private spelled(form: string, found: readonly { conversation: IndexedConversation; spots: readonly IndexedMessage[] }[]): string {
    for (const { conversation, spots } of found) {
      for (const text of [...spots.map((line) => this.index.textOf(conversation.id, line)), conversation.title]) {
        const word = wordsOf(text).find((one) => one.form === form);
        if (word) return text.slice(word.at, word.at + word.len);
      }
    }
    return form;
  }

  /** Ein Gespräch ohne Worttreffer zeigen, mit seiner ersten Frage. */
  plain(sessionId: string): ConversationHit | null {
    const one = this.index.get(sessionId);
    const first = one?.lines.find((line) => line.role === "user") ?? one?.lines[0];
    return one && first ? this.hit(one, [first], { sure: false, count: 0, marks: new Set() }) : null;
  }

  private candidates(terms: readonly Term[], inRange: (message: IndexedMessage) => boolean): { candidates: Candidate[]; searched: number } {
    const candidates: Candidate[] = [];
    let searched = 0;
    const strong = (weights: readonly number[]): boolean => weights.some((weight, i) => weight > 0 && !terms[i]!.hint);
    for (const conversation of this.index.conversations()) {
      const lines = conversation.lines.filter(inRange);
      if (lines.length === 0) continue;
      searched += 1;
      const title = terms.map((term) => bestIn(conversation.titleForms, term.forms));
      const hits = lines.map((line) => ({ line, weights: terms.map((term) => bestIn(line.forms, term.forms)) })).filter((line) => strong(line.weights));
      if (hits.length > 0 || strong(title)) candidates.push({ conversation, title, lines: hits });
    }
    return { candidates, searched };
  }

  private term(word: string, open: boolean): Term {
    const term: Term = { forms: direct(this.index, word, open), corrected: null, weight: 0, hint: false };
    // „loeschen“, auf einer Tastatur ohne Umlaute geschrieben.
    if (term.forms.size === 0) term.forms = direct(this.index, word.replace(/([aou])e/g, "$1"), open);
    if (term.forms.size > 0) return term;
    for (const { id, distance } of similar(this.index, word)) {
      term.corrected ??= this.index.forms[id]!;
      for (const [same, weight] of direct(this.index, this.index.forms[id]!, false)) add(term.forms, same, weight * TYPO[distance]!);
    }
    return term;
  }

  private hit(one: IndexedConversation, spots: readonly IndexedMessage[], { sure, count, marks }: { sure: boolean; count: number; marks: ReadonlySet<string> }): ConversationHit {
    return {
      sessionId: one.id,
      title: markedSnippet(one.title, marks, 200),
      archived: one.archived,
      updatedAt: one.updatedAt,
      sure,
      count,
      spots: spots.map((line) => ({ seq: line.seq, ts: line.ts, role: line.role === "user" ? "question" : "answer", snippet: markedSnippet(this.index.textOf(one.id, line), marks) })),
    };
  }

  /** Nur ein Zeitraum, kein Wort: Was war da? Jedes Gespräch mit seiner ersten Frage aus dieser Zeit. */
  private period(inRange: (message: IndexedMessage) => boolean): ConversationHit[] {
    return [...this.index.conversations()].flatMap((one) => {
      const lines = one.lines.filter(inRange);
      const first = lines.find((line) => line.role === "user") ?? lines[0];
      return first ? [{ one, first, last: lines.at(-1)!.ts, count: lines.length }] : [];
    }).sort((a, b) => (a.last < b.last ? 1 : -1)).slice(0, MAX_RESULTS)
      .map(({ one, first, count }) => this.hit(one, [first], { sure: true, count, marks: new Set() }));
  }
}

function rate(one: Candidate, terms: readonly Term[], asked: number) {
  let covered = 0;
  let sum = 0;
  for (const [i, term] of terms.entries()) {
    const weights = one.lines.map((line) => line.weights[i]!).filter((weight) => weight > 0);
    const title = one.title[i]!;
    const best = Math.max(title, ...weights);
    if (!term.hint && best > 0) covered += term.weight * Math.min(1, best + 0.1);
    sum += term.weight * (best * (1 + 0.2 * Math.log1p(weights.length)) + title * 1.2);
  }
  const coverage = asked > 0 ? covered / asked : 0;
  if (coverage < MIN_COVERAGE) return null;
  // Die eigene Frage hat man eher im Kopf als die Antwort.
  const value = (weights: readonly number[], line: IndexedMessage): number => weights.reduce((total, weight, i) => total + terms[i]!.weight * weight, 0) * (line.role === "user" ? 1.15 : 1);
  const spots = one.lines.map(({ line, weights }) => ({ line, value: value(weights, line) })).sort((a, b) => b.value - a.value || (a.line.ts < b.line.ts ? 1 : -1));
  const top = spots[0]?.value ?? 0;
  const closeness = Math.min(1, top / asked);
  return {
    conversation: one.conversation,
    score: sum * (0.3 + 0.7 * coverage * coverage) * (0.5 + closeness),
    sure: coverage >= SURE_COVERAGE,
    count: spots.length,
    spots: spots.slice(0, MAX_SPOTS).filter((spot) => spot.value >= top * 0.5).map((spot) => spot.line),
  };
}
