/**
 * P112 T112.96 — Terminal-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createTerminalFeature } from "../features/terminal/index.ts";
import { createTerminalHttpClient } from "../features/terminal/infrastructure/api.ts";
import { createLastSessionStore } from "../features/terminal/infrastructure/last-session.ts";
// Kopieren in die Ablage (bestehende Baseline-Kante).
import { copyIntoShelf } from "./clipboard-copy.ts";
import { openLayer } from "./layers.ts";
import { appHttp } from "../shared/session/http.ts";

/** Einmal aus wirePwaFrame. */
export function wireTerminalFeature(): ReturnType<typeof createTerminalFeature> {
  return createTerminalFeature({
    api: createTerminalHttpClient(appHttp),
    last: createLastSessionStore(),
    clipboard: {
      copy: (text) => copyIntoShelf(text, "markierung"),
      read: typeof navigator.clipboard?.readText === "function" ? () => navigator.clipboard.readText() : null,
    },
    openFiles: () => openLayer("files"),
  });
}
