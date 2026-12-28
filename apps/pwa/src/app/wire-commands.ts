/**
 * P112 T112.84 — Commands-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 * Nicht-allowlisted shared / StatusNote (bestehende Baseline-Kanten).
 */
import type { WorkspaceContent } from "./workspace/content.ts";
import { createCommandsFeature } from "../features/commands/index.ts";
import { createCommandsHttpClient } from "../features/commands/infrastructure/api.ts";
import { commandContext, currentField, field, getHere } from "./command-context.ts";
import { jumpToSource, sourcesOf, subscribeSources } from "./sources.ts";
import { registerShortcut } from "./shortcut-registry.ts";
import type { StatusNotesStore } from "../features/session/application/status-notes.ts";
import { remoteHost } from "../shared/session/host.ts";
import { preselectProject } from "../features/new-session/infrastructure/prefill.ts";
import { pageHash, sessionHash } from "./route.ts";
import { openLayer } from "./layers.ts";
import { canDetach } from "./windows/DetachButton.tsx";
import { appHttp } from "../shared/session/http.ts";


const http = createCommandsHttpClient(appHttp);

/** Einmal aus wirePwaFrame; liefert CommandBar für App/Workspace. */
export function wireCommandsFeature(opts: {
  openContent: (ref: {
    sessionId: string;
    hostId?: string;
    content?: WorkspaceContent;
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
      openLayer,
      canOpenDesk: canDetach,
    },
  });
}
