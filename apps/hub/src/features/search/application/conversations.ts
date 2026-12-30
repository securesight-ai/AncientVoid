import type { ConversationMeaningResponse, ConversationSearchResponse } from "@ancientvoid/contracts";
import { ConversationIndex } from "./conversation-index.ts";
import { ConversationMeaning } from "./conversation-meaning.ts";
import { ConversationSearch, type ConversationQuery } from "./conversation-search.ts";
import type { ConversationStore, HelperModel } from "./ports.ts";
import type { SessionTextIndex } from "./session-text-index.ts";

/** So alt darf der Bestand sein: Ein Zug, der gerade fertig wurde, soll sofort findbar sein. */
const FRESH_MS = 250;

interface Shelf {
  project: string;
  index: ConversationIndex;
  words: ConversationSearch;
  meaning: ConversationMeaning | null;
}

/** Die Gesprächssuche des Chats (ADR-0191), wie die Routen sie benutzen. */
export class Conversations {
  private readonly transcript: SessionTextIndex;
  private readonly store: ConversationStore;
  private readonly model: HelperModel | null;
  /** Der Chat hat ein Projekt. Fragt jemand nach einem anderen, tritt dessen Bestand an die Stelle; laufende Anfragen behalten ihren. */
  private shelf: Shelf | null = null;

  constructor(transcript: SessionTextIndex, store: ConversationStore, model: HelperModel | null) {
    this.transcript = transcript;
    this.store = store;
    this.model = model;
  }

  async search(project: string, query: ConversationQuery): Promise<ConversationSearchResponse> {
    const { words, meaning } = await this.fresh(project);
    return { ...words.search(query), meaning: meaning !== null };
  }

  /** Dauert Sekunden und kostet einen Modellaufruf; die Oberfläche fragt erst, wenn die Wörter nicht reichen. */
  async byMeaning(project: string, query: string, signal: AbortSignal): Promise<ConversationMeaningResponse> {
    if (!this.model) return { status: "unavailable", results: [] };
    const { words, meaning } = await this.fresh(project);
    const picks = await meaning!.pick(query, signal);
    if (picks === null) return { status: "silent", results: [] };
    return { status: "ready", results: picks.flatMap((id) => words.plain(id) ?? []) };
  }

  private async fresh(project: string): Promise<Shelf> {
    await this.transcript.refreshIfStale(FRESH_MS);
    if (this.shelf?.project !== project) {
      const index = new ConversationIndex(this.store, project);
      this.shelf = { project, index, words: new ConversationSearch(index), meaning: this.model ? new ConversationMeaning(index, this.model) : null };
    }
    const { shelf } = this;
    await shelf.index.sync();
    return shelf;
  }
}
