/** Port-Typen und Abhängigkeiten für die Zwischenablage-Ablage (T112.76). */

type ShelfOrigin =
  | "diktat"
  | "markierung"
  | "eintrag"
  | "befehl"
  | "kennung"
  | "text"
  | "andere-app";

export interface ShelfEntry {
  id: string;
  text: string;
  origin: ShelfOrigin;
  at: string;
  uses: number;
  cut: boolean;
  kind?: "text" | "bild";
  asset?: string;
  mime?: string;
  bytes?: number;
  width?: number;
  height?: number;
}

export interface ImageAsset {
  id: string;
  at: number;
  mime: string;
  bytes: number;
  width: number;
  height: number;
  blob: Blob;
}

export type ReplaySummary = {
  id: string;
  seconds: number;
  at: number;
  mime: string;
  engine: string;
  text: string;
  failed: boolean;
  reason: string;
};

/** Port: Ablage-Zustand (shared/clipboard-shelf, nicht allowlisted). */
export interface ClipboardShelfPort {
  clearShelf(): void;
  dropShelf(id: string): void;
  SHELF_LEVELS: number;
  SHELF_MAX: number;
  SHELF_ORIGIN_LABEL: Record<ShelfOrigin, string>;
  imageCaption(entry: ShelfEntry): string;
  subscribeOpenShelf(fn: () => void): () => void;
  subscribeShelf(fn: () => void): () => void;
  useShelf(id: string): ShelfEntry | null;
  visibleShelf(): ShelfEntry[];
  pushShelf(text: string, origin: ShelfOrigin, opts?: { secret?: boolean }): ShelfEntry | null;
  pushShelfImage(input: {
    asset: string;
    mime: string;
    bytes: number;
    width: number;
    height: number;
    origin?: ShelfOrigin;
  }): ShelfEntry | null;
}

/** Port: zurück ins System-Clipboard (app/clipboard-copy). */
export interface ClipboardCopyPort {
  copyImageIntoSystem(blob: Blob, mime: string): Promise<boolean>;
  copyTextIntoSystem(text: string): Promise<boolean>;
}

/** Port: Einfügen in fokussiertes Feld (features/stt/paste-target). */
export interface ClipboardPastePort {
  pasteTranscript(
    text: string,
    opts: { shelve?: boolean },
  ): Promise<"pasted" | "clipboard-only" | "nowhere">;
}

/** Port: Sprachnachricht neu erkennen / verwerfen (features/stt/replay-recognize). */
export interface ClipboardRecognizePort {
  reRecognize(aufnahme: ReplaySummary): Promise<{ ok: boolean; note: string }>;
  discardReplay(aufnahme: ReplaySummary): Promise<void>;
}
