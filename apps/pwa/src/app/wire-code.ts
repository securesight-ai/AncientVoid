/**
 * P112 T112.79 — Code-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import type { WorkspaceContent } from "./workspace/content.ts";
import { createCodeFeature } from "../features/code/index.ts";
import { createCodeHttpClient } from "../features/code/infrastructure/api.ts";
import { createBrowserHttpClient } from "../features/browser/infrastructure/api.ts";
import { field, registerField, touchField } from "./command-context.ts";
import { openLayer } from "./layers.ts";
import { browserHash, codeHash, parseAppHash, sessionHash } from "./route.ts";
import { appHttp } from "../shared/session/http.ts";


const http = createCodeHttpClient(appHttp);
const browserHttp = createBrowserHttpClient(appHttp);

/** Entwurf der Session aus dem lokalen Speicher, unter demselben Schluessel, unter dem die Session ihn schreibt. */
export function replyDraft(sessionId: string): string {
  const live = field("reply")?.get();
  if (live !== undefined) return live;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(`ancientvoid.draft.local.${sessionId}`) ?? "null");
    return typeof stored === "object" && stored !== null && "text" in stored && typeof stored.text === "string" ? stored.text : "";
  } catch {
    return "";
  }
}

/** Einmal aus wirePwaFrame; liefert CodePane für SessionCodeKit. */
export function wireCodeFeature(opts: {
  openContent: (ref: {
    sessionId: string;
    hostId?: string;
    content?: WorkspaceContent;
  }) => boolean;
}): ReturnType<typeof createCodeFeature> {
  return createCodeFeature({
    api: http,
    shell: {
      codeHash,
      sessionHash,
      registerField: (id, fieldHandle) => registerField(id, fieldHandle),
      touchField: (id) => touchField(id),
      openBrowser: (sessionId, url) => {
        // EPIC-P119 T119.7: der Arbeitsplatz steht in der Adresse, damit ⧉ ihn ablegen kann.
        const route = parseAppHash(location.hash || "#/");
        const hostId = route.view === "tail" && route.sessionId === sessionId ? route.hostId : undefined;
        const next = browserHash(sessionId, hostId);
        if (location.hash !== next) location.hash = next;
        openLayer("browser");
        if (url) void browserHttp.browserOpen(sessionId, url).catch(() => undefined);
      },
      replyDraft,
    },
    openContent: opts.openContent,
  });
}
