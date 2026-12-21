/**
 * P112 T112.84 — Commands-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 * Nicht-allowlisted shared / StatusNote (bestehende Baseline-Kanten).
 */
import { createCommandsFeature } from "../features/commands/index.ts";
import { createCommandsHttpClient } from "../features/commands/infrastructure/api.ts";
import { commandContext, currentField, field, getHere } from "./command-context.ts";
import { jumpToSource, sourcesOf, subscribeSources } from "./sources.ts";
import { registerShortcut } from "./shortcut-registry.ts";
import type { StatusNotesStore } from "../features/session/application/status-notes.ts";
import { remoteHost } from "../shared/session/host.ts";
import { preselectProject } from "../features/new-session/infrastructure/prefill.ts";
import { pageHash, sessionHash } from "./route.ts";
import { appHttp } from "../shared/session/http.ts";

/** Kopie aus app/workspace/content.ts (EPIC-P112 T112.146): Kachelinhalt, wie das Raster ihn oeffnet. */
export type OpenContent =
  | { kind: "page"; page: "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups"; vaultFile?: string; vaultTab?: "wissen"; statTab?: "hosts" | "metriken" | "inferenz" | "evaluation"; hash?: string }
  | { kind: "session"; tab: "chat" | "verlauf" | "bericht" | "diff" | "graph" | "git" | "datei" | "forge" | "suche" | "code" | "umgebung"; file?: string; code?: { path: string; line: number | null }; seq?: number; seqAt?: number }
  | { kind: "file"; target: string; path: string; sha?: string }
  | { kind: "search" }
  | { kind: "browser" }
  | { kind: "devices" };

const http = createCommandsHttpClient(appHttp);

/** Einmal aus wirePwaFrame; liefert CommandBar für App/Workspace. */
export function wireCommandsFeature(opts: {
  openContent: (ref: {
    sessionId: string;
    hostId?: string;
    content?: OpenContent;
  }) => boolean;
  setOverviewFilter: (filter: string) => void;
  requestCodeSearch: () => void;
  statusNotes: StatusNotesStore;
}): ReturnType<typeof createCommandsFeature> {
  return createCommandsFeature({
    api: http,
    shell: {
      pageHash: (page) => pageHash(page),
      sessionHash,
      remoteHost,
      commandContext,
      currentField,
      field: (id) => field(id),
      getHere: () => {
        const h = getHere();
        return { sessionId: h.sessionId, hostId: h.hostId };
      },
      sourcesOf: (target) =>
        sourcesOf(target).map((s) => ({
          label: s.label,
          excerpt: s.excerpt,
          hash: s.hash,
          ...(s.view === "forge" ? { view: "forge" as const } : {}),
        })),
      jumpToSource,
      subscribeSources: (fn) => subscribeSources(() => fn()),
      readStatusNote: opts.statusNotes.read,
      requestOpenStatusNote: opts.statusNotes.requestOpen,
      subscribeStatusNotes: opts.statusNotes.subscribe,
      registerShortcut,
      preselectProject,
      openContent: opts.openContent,
      setOverviewFilter: opts.setOverviewFilter,
      requestCodeSearch: opts.requestCodeSearch,
    },
  });
}
