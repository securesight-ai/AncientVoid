/**
 * P112 — Overview-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 * Fenster-Callbacks und fremde Ansichten kommen als Ports; die Statusregel bindet der Eigentümer session.
 */
import { h } from "preact";
import { createOverviewFeature, type OverviewFeature } from "../features/overview/index.ts";
import { createOverviewHttpClient } from "../features/overview/infrastructure/api.ts";
import type { OverviewShell } from "../features/overview/application/ports.ts";
import type { OverviewFrame } from "../features/overview/application/frame.ts";
import { initSeen, isUnseen, seenKey } from "../features/overview/infrastructure/seen.ts";
import {
  armFirstRun,
  dismissFirstSignal,
  firstSignalPending,
  subscribeFirstApproval,
} from "../features/overview/infrastructure/first-run.ts";
import type { ApprovalsFeature } from "../features/approvals/index.ts";
import type { DiscoveryFeature } from "../features/discovery/index.ts";
import type { VcsFeature } from "../features/vcs/index.ts";
import { HandoverModal, type HandoverApi } from "../features/session/presentation/Handover.tsx";
import { LeadHandoverModal } from "../features/session/presentation/LeadHandover.tsx";
import { loadTail } from "../features/session/infrastructure/tail-cache.ts";
import { runProgress } from "../features/session/domain/run-progress.ts";
import { sessionDisplay } from "../features/session/domain/display-state.ts";
import { registerField } from "./command-context.ts";
import { graphHash, sessionHash } from "./route.ts";
import { targetKey, type WindowTarget } from "./windows/protocol.ts";
import { useOpenWindows } from "./windows/windows.ts";
import { remoteHost } from "../shared/session/host.ts";
import { appHttp } from "../shared/session/http.ts";

export type WireOverviewOpts = {
  registerShortcut: OverviewShell["registerShortcut"];
  asWindowTarget: (target: Record<string, unknown> & { kind: string }) => WindowTarget;
  /** Übergabe-Modal aus der Übersicht: die Session-HTTP des Hosts (app/api.ts). */
  hostApi: (hostId: string | null | undefined) => HandoverApi;
  renderSkillSuggestions: OverviewFrame["renderSkillSuggestions"];
  openFilesRoot: OverviewFrame["openFilesRoot"];
  discovery: DiscoveryFeature;
  approvals: ApprovalsFeature;
  vcs: VcsFeature;
};

/** Einmal aus wirePwaFrame; liefert die Übersicht (Dashboard, Statusfilter). */
export function wireOverviewFeature(opts: WireOverviewOpts): OverviewFeature {
  return createOverviewFeature({
    api: createOverviewHttpClient(appHttp),
    hashes: {
      graph: graphHash,
      session: sessionHash,
    },
    firstRun: {
      arm: armFirstRun,
      dismissSignal: dismissFirstSignal,
      signalPending: firstSignalPending,
      subscribe: subscribeFirstApproval,
    },
    shell: {
      registerField: (id, field) => registerField(id as "session_filter", field),
      registerShortcut: opts.registerShortcut,
      seen: { key: seenKey, init: initSeen, isUnseen },
      sessionPlan: (session) => {
        const tail = loadTail(remoteHost(session.hostId) ?? "local", session.id);
        if (!tail || (tail.events.at(-1)?.seq ?? 0) < session.lastSeq) return null;
        const progress = runProgress(tail.events, session.status);
        return progress && progress.source === "todos" && progress.total > 0
          ? { done: progress.done, total: progress.total }
          : null;
      },
      renderDiscovery: (props) => h(opts.discovery.DiscoveryPane, { onOpen: props.onOpen as never }),
      renderHandover: (props) =>
        h(HandoverModal, {
          session: props.session as never,
          api: opts.hostApi(props.session.hostId),
          onClose: props.onClose,
          onHandedOver: props.onHandedOver as never,
        }),
      // EPIC-P117 T117.15: „Hier weiterarbeiten…“ — das Modul holt sich die Session-HTTP des Hosts selbst.
      renderLeadHandover: (props) =>
        h(LeadHandoverModal, {
          session: props.session as never,
          onClose: props.onClose,
          onMoved: props.onMoved,
        }),
      renderCardDecision: (props) =>
        h(opts.approvals.CardDecision, { req: props.req as never, onDecided: props.onDecided }),
    },
    display: sessionDisplay,
    frame: {
      renderSkillSuggestions: opts.renderSkillSuggestions,
      useOpenWindows,
      targetKey: (t) => targetKey(opts.asWindowTarget(t)),
      openFilesRoot: opts.openFilesRoot,
      renderVcsRail: (props) => h(opts.vcs.VcsRail, props),
    },
  });
}
