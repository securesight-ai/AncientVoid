import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type {
  ClipboardCopyPort,
  ClipboardPastePort,
  ClipboardRecognizePort,
  ClipboardShelfPort,
} from "./application/ports.ts";
import type { ClipboardFrame } from "./application/frame.ts";
import { ClipboardFrameContext } from "./application/frame-context.ts";
import { useShelfCount } from "./application/use-shelf-count.ts";
import { dropImage, getImage } from "./infrastructure/images.ts";
import { createIngest } from "./infrastructure/ingest.ts";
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
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: ClipboardFrame;
}

export function createClipboardFeature(deps: ClipboardFeatureDeps): ClipboardFeature {
  const ingest = createIngest({ pushShelf: deps.shelf.pushShelf, pushShelfImage: deps.shelf.pushShelfImage });
  const frame: ClipboardFrame = {
    shelf: deps.shelf,
    copy: deps.copy,
    paste: deps.paste,
    recognize: deps.recognize,
    images: { dropImage, getImage },
    ingest,
    replay: { listRecordings, subscribeReplay },
    attach: { requestAttach },
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(ClipboardFrameContext.Provider, { value: frame }, children) as VNode;
  return { ClipboardShelf, ShelfGlyph, useShelfCount, requestAttach, Provider, frame };
}
