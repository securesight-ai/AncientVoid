import type {
  ClipboardCopyPort,
  ClipboardPastePort,
  ClipboardRecognizePort,
  ClipboardShelfPort,
  ImageAsset,
  ReplaySummary,
} from "./ports.ts";

type ClipboardImagesApi = {
  dropImage(id: string): Promise<void>;
  getImage(id: string): Promise<ImageAsset | undefined>;
};

type ClipboardIngestApi = {
  erlaubnisLage(): Promise<"erlaubt" | "verweigert" | "weiss nicht">;
  ingestEnabled(): boolean;
  installClipboardIngest(): () => void;
  setIngestEnabled(an: boolean): void;
  subscribeIngest(fn: () => void): () => void;
};

type ClipboardReplayApi = {
  listRecordings(): Promise<ReplaySummary[]>;
  subscribeReplay(fn: () => void): () => void;
};

type ClipboardAttachApi = {
  requestAttach(file: File): void;
};

export type ClipboardFrame = {
  shelf: ClipboardShelfPort;
  copy: ClipboardCopyPort;
  paste: ClipboardPastePort;
  recognize: ClipboardRecognizePort;
  images: ClipboardImagesApi;
  ingest: ClipboardIngestApi;
  replay: ClipboardReplayApi;
  attach: ClipboardAttachApi;
};
