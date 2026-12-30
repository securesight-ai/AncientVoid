/**
 * Wortindex über die Gespräche **eines** Projekts (ADR-0191). Er liegt im Speicher und entsteht aus `transcript_lines`, also aus
 * dem Bestand, den die Suche ohnehin führt (K7: jederzeit neu ableitbar). Gelesen werden nur Fragen und Antworten; die
 * Werkzeugspuren machen über neun Zehntel der Zeilen aus und sind im Chat nicht zu sehen.
 */
import { stripChatStyleMarker, type TranscriptRole } from "@ancientvoid/contracts";
import { stemOf, wordsOf } from "../domain/words.ts";
import type { ConversationLine, ConversationStore } from "./ports.ts";

export interface IndexedConversation {
  id: string;
  title: string;
  archived: boolean;
  updatedAt: string;
  /** Zeilen dieses Gesprächs, in Reihenfolge. */
  lines: IndexedMessage[];
  /** Der Titel zählt wie eine eigene Zeile ohne Nachricht. */
  titleForms: ReadonlySet<number>;
  lastSeq: number;
  firstLineId: number | null;
}

export interface IndexedMessage {
  seq: number;
  ts: string;
  role: TranscriptRole;
  forms: ReadonlySet<number>;
}

/** Die Vorschlagszeile am Ende einer Antwort steht im Chat als Knöpfe, nicht als Text. */
const SUGGESTION_LINE = /\n[^\n]*(?:>>|folgefragen|weiterfragen|follow-?ups?|suggestions)\s*:?[^\n]*\|[^\n]*\s*$/i;

/** Das Ziel eines Verweises `[Text](Ziel)` steht nicht im Chat, seine Wortteile wären Zufallstreffer. */
const LINK_TARGET = /\]\([^)\s]*\)/g;

/** Was der Mensch von dieser Nachricht wirklich sieht. */
function visibleText(role: TranscriptRole, text: string): string {
  const own = stripChatStyleMarker(text);
  return (role === "user" ? own : own.replace(SUGGESTION_LINE, "")).replace(LINK_TARGET, "]");
}

/** Ab so vielen gelesenen Gesprächen bekommt der Hub zwischendurch Luft für andere Anfragen. */
const YIELD_EVERY = 25;

export class ConversationIndex {
  private readonly store: ConversationStore;
  private readonly project: string;
  private syncing: Promise<void> | null = null;
  private readonly known = new Map<string, IndexedConversation>();
  /** Wortformen und ihr Stamm, gleiche Stelle in beiden Listen. */
  readonly forms: string[] = [];
  readonly stems: string[] = [];
  private readonly ids = new Map<string, number>();

  constructor(store: ConversationStore, project: string) {
    this.store = store;
    this.project = project;
  }

  conversations(): IterableIterator<IndexedConversation> {
    return this.known.values();
  }

  get(id: string): IndexedConversation | undefined {
    return this.known.get(id);
  }

  /** Wörter, die dieses Gespräch von den anderen unterscheiden, die wichtigsten zuerst. */
  typicalWords(one: IndexedConversation, max: number): string[] {
    const often = new Map<number, number>();
    for (const line of one.lines) for (const id of line.forms) often.set(id, (often.get(id) ?? 0) + (line.role === "user" ? 2 : 1));
    const all = [...this.known.values()];
    const carrying = (id: number): number => all.filter((other) => other.lines.some((line) => line.forms.has(id))).length;
    return [...often].filter(([id]) => /^\p{L}{4,}$/u.test(this.forms[id]!))
      .sort((a, b) => b[1] - a[1]).slice(0, max * 8)
      .map(([id, count]) => ({ word: this.forms[id]!, value: count * Math.log(1 + all.length / carrying(id)) }))
      .sort((a, b) => b.value - a.value).slice(0, max).map((one) => one.word);
  }

  textOf(id: string, message: IndexedMessage): string {
    return visibleText(message.role, this.store.conversationText(id, message.seq) ?? "");
  }

  /** Neue Nachrichten, Titel und Löschungen nachziehen. Gleichzeitige Anfragen teilen sich einen Durchlauf. */
  sync(): Promise<void> {
    this.syncing ??= this.pull().finally(() => (this.syncing = null));
    return this.syncing;
  }

  private async pull(): Promise<void> {
    const rows = this.store.conversationsOf(this.project);
    const present = new Set(rows.map((row) => row.id));
    for (const id of this.known.keys()) if (!present.has(id)) this.known.delete(id);
    let read = 0;
    for (const row of rows) {
      let entry = this.known.get(row.id);
      // Der Index wurde für dieses Gespräch neu aufgebaut (die Datei wurde kürzer): von vorn lesen.
      if (!entry || entry.firstLineId !== row.firstLineId) {
        entry = { id: row.id, title: "", archived: false, updatedAt: "", lines: [], titleForms: new Set(), lastSeq: -1, firstLineId: row.firstLineId };
        this.known.set(row.id, entry);
      }
      if (entry.title !== row.title) {
        entry.title = row.title;
        entry.titleForms = this.formsOf(row.title);
      }
      entry.archived = row.archived;
      entry.updatedAt = row.updatedAt;
      if (row.firstLineId === null) continue;
      const fresh = this.store.conversationLines(row.id, entry.lastSeq);
      for (const line of fresh) this.add(entry, line);
      if (fresh.length > 0 && ++read % YIELD_EVERY === 0) await new Promise((done) => setImmediate(done));
    }
  }

  private add(entry: IndexedConversation, line: ConversationLine): void {
    entry.lastSeq = Math.max(entry.lastSeq, line.seq);
    const forms = this.formsOf(visibleText(line.role, line.text));
    if (forms.size > 0) entry.lines.push({ seq: line.seq, ts: line.ts, role: line.role, forms });
  }

  private formsOf(text: string): Set<number> {
    const forms = new Set<number>();
    for (const { form } of wordsOf(text)) {
      let id = this.ids.get(form);
      if (id === undefined) {
        id = this.forms.length;
        this.ids.set(form, id);
        this.forms.push(form);
        this.stems.push(stemOf(form));
      }
      forms.add(id);
    }
    return forms;
  }
}
