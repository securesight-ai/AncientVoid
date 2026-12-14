import type {
  ClipboardCopyPort,
  ClipboardPastePort,
  ClipboardRecognizePort,
  ClipboardShelfPort,
} from "./application/ports.ts";
import { resetClipboard, wireClipboard } from "./application/frame.ts";
import { useShelfCount } from "./application/use-shelf-count.ts";
import { dropImage, getImage } from "./infrastructure/images.ts";
import {
  bindIngestShelf,
  erlaubnisLage,
  ingestEnabled,
  installClipboardIngest,
  setIngestEnabled,
  subscribeIngest,
} from "./infrastructure/ingest.ts";
import { listRecordings, subscribeReplay } from "../../shared/session/stt-replay.ts";
import { requestAttach } from "../../shared/session/attach-external.ts";
import { ClipboardShelf } from "./presentation/ClipboardShelf.tsx";
import { ShelfGlyph } from "./presentation/ShelfGlyph.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface ClipboardFeatureDeps {
  shelf: ClipboardShelfPort;
  copy: ClipboardCopyPort;
  paste: ClipboardPastePort;
  recognize: ClipboardRecognizePort;
}

export interface ClipboardFeature {
  ClipboardShelf: typeof ClipboardShelf;
  ShelfGlyph: typeof ShelfGlyph;
  useShelfCount: typeof useShelfCount;
  requestAttach: typeof requestAttach;
}

export function createClipboardFeature(deps: ClipboardFeatureDeps): ClipboardFeature {
  resetClipboard();
  bindIngestShelf({
    pushShelf: deps.shelf.pushShelf,
    pushShelfImage: deps.shelf.pushShelfImage,
  });
  wireClipboard({
    shelf: deps.shelf,
    copy: deps.copy,
    paste: deps.paste,
    recognize: deps.recognize,
    images: { dropImage, getImage },
    ingest: {
      erlaubnisLage,
      ingestEnabled,
      installClipboardIngest,
      setIngestEnabled,
      subscribeIngest,
    },
    replay: { listRecordings, subscribeReplay },
    attach: { requestAttach },
  });
  return { ClipboardShelf, ShelfGlyph, useShelfCount, requestAttach };
}

export type {
  ClipboardCopyPort,
  ClipboardPastePort,
  ClipboardRecognizePort,
  ClipboardShelfPort,
  ReplaySummary,
  ShelfEntry,
  ShelfOrigin,
} from "./application/ports.ts";
