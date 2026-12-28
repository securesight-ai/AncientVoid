/**
 * P112 T112.84 — Commands-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 * Nicht-allowlisted shared / StatusNote (bestehende Baseline-Kanten).
 */
import type { WorkspaceContent } from "./workspace/content.ts";
import { createCommandsFeature } from "../features/commands/index.ts";
import type { CommandsShell } from "../features/commands/application/ports.ts";
import { createCommandsHttpClient } from "../features/commands/infrastructure/api.ts";
import { commandContext, currentField, field, getHere } from "./command-context.ts";
import { jumpToSource, sourcesOf, subscribeSources } from "./sources.ts";
import { registerShortcut, runShortcut } from "./shortcut-registry.ts";
import { KEY_ACTIONS, spokenAction } from "./key-actions.ts";
import { noteUse, readLearned, standOf } from "./key-learning.ts";
import { tApp } from "./i18n.ts";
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
  listen: CommandsShell["listen"];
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
      runAction: runShortcut,
      showList: (on) => {
        const split = document.querySelector(".split");
        if (!split) return false;
        return split.classList.contains("list-collapsed") !== on || runShortcut("list.toggle");
      },
      listen: opts.listen,
      noteSpoken: (step) => {
        const id = spokenAction(step);
        if (id) noteUse(id);
      },
      phrases: () => {
        const { actions } = readLearned();
        return KEY_ACTIONS.flatMap((a) => (a.say && standOf(actions[a.id]) !== "sitzt" ? [tApp(a.say)] : [])).slice(0, 4);
      },
    },
  });
}
