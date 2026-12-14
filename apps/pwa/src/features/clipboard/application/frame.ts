import type {
  ClipboardCopyPort,
  ClipboardPastePort,
  ClipboardRecognizePort,
  ClipboardShelfPort,
  ImageAsset,
  ReplaySummary,
} from "./ports.ts";

export type ClipboardImagesApi = {
  dropImage(id: string): Promise<void>;
  getImage(id: string): Promise<ImageAsset | undefined>;
};

export type ClipboardIngestApi = {
  erlaubnisLage(): Promise<"erlaubt" | "verweigert" | "weiss nicht">;
  ingestEnabled(): boolean;
  installClipboardIngest(): () => void;
  setIngestEnabled(an: boolean): void;
  subscribeIngest(fn: () => void): () => void;
};

export type ClipboardReplayApi = {
  listRecordings(): Promise<ReplaySummary[]>;
  subscribeReplay(fn: () => void): () => void;
};

export type ClipboardAttachApi = {
  requestAttach(file: File): void;
};

export type ClipboardWired = {
  shelf: ClipboardShelfPort;
  copy: ClipboardCopyPort;
  paste: ClipboardPastePort;
  recognize: ClipboardRecognizePort;
  images: ClipboardImagesApi;
  ingest: ClipboardIngestApi;
  replay: ClipboardReplayApi;
  attach: ClipboardAttachApi;
};

let wired: ClipboardWired | null = null;

export function wireClipboard(next: ClipboardWired): void {
  if (wired) throw new Error("clipboard already wired");
  wired = next;
}

export function resetClipboard(): void {
  wired = null;
}

function requireFrame(): ClipboardWired {
  if (!wired) throw new Error("clipboard: nicht verdrahtet");
  return wired;
}

export function clipboardShelf(): ClipboardShelfPort {
  return requireFrame().shelf;
}

export function clipboardCopy(): ClipboardCopyPort {
  return requireFrame().copy;
}

export function clipboardPaste(): ClipboardPastePort {
  return requireFrame().paste;
}

export function clipboardRecognize(): ClipboardRecognizePort {
  return requireFrame().recognize;
}

export function clipboardImages(): ClipboardImagesApi {
  return requireFrame().images;
}

export function clipboardIngest(): ClipboardIngestApi {
  return requireFrame().ingest;
}

export function clipboardReplay(): ClipboardReplayApi {
  return requireFrame().replay;
}

export function clipboardAttach(): ClipboardAttachApi {
  return requireFrame().attach;
}
