/**
 * P112 — Overview-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 * Fenster-Callbacks und fremde Ansichten kommen als Ports; die Statusregel bindet der Eigentümer session.
 */
import { h } from "preact";
import { createOverviewFeature, type OverviewFeature } from "../features/overview/index.ts";
import { createOverviewHttpClient } from "../features/overview/infrastructure/api.ts";
import type { OverviewShell } from "../features/overview/application/ports.ts";
import type { OverviewFrame } from "../features/overview/application/frame.ts";
import { subscribeSeen } from "../features/session/infrastructure/seen.ts";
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
import { sessionDisplay } from "../features/session/domain/display-state.ts";
import { registerField } from "./command-context.ts";
import { graphHash, sessionHash } from "./route.ts";
import { targetKey } from "./windows/protocol.ts";
import { usePanelWindows } from "./windows/windows.ts";
import { useSessionsElsewhere } from "./desks/live.ts";
import { remoteHost } from "../shared/session/host.ts";
import { appHttp } from "../shared/session/http.ts";

export type WireOverviewOpts = {
  registerShortcut: OverviewShell["registerShortcut"];
  /** Übergabe-Modal aus der Übersicht: die Session-HTTP des Hosts (app/api.ts). */
  hostApi: (hostId: string | null | undefined) => HandoverApi;
  renderSkillSuggestions: OverviewFrame["renderSkillSuggestions"];
  renderProjectMemory: OverviewFrame["renderProjectMemory"];
  openFilesRoot: OverviewFrame["openFilesRoot"];
  discovery: DiscoveryFeature;
  approvals: ApprovalsFeature;
  vcs: VcsFeature;
};

/** Einmal aus wirePwaFrame; liefert die Übersicht (Dashboard, Statusfilter). */
/** Der Ordner der Chat-Flaeche: einmal geholt, dann behalten; ein Fehlversuch wird erneut versucht. */
let chatOrdner: string | null | undefined;
function chatProject(): string | null {
  if (chatOrdner === undefined) {
    void appHttp
      .api<{ project: string }>("/api/chat/profile")
      .then((profil) => {
        chatOrdner = profil.project;
      })
      .catch(() => {
        chatOrdner = undefined;
      });
    return null;
  }
  return chatOrdner;
}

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
      registerField: (id, field) => registerField(id, field),
      registerShortcut: opts.registerShortcut,
      seen: { key: seenKey, init: initSeen, isUnseen, subscribe: subscribeSeen },
      renderDiscovery: (props) => h(opts.discovery.DiscoveryPane, { onOpen: props.onOpen }),
      renderHandover: (props) =>
        h(HandoverModal, {
          session: props.session,
          api: opts.hostApi(props.session.hostId),
          onClose: props.onClose,
          onHandedOver: props.onHandedOver,
        }),
        // EPIC-P117 T117.15: „Hier weiterarbeiten…“ — das Modul holt sich die Session-HTTP des Hosts selbst.
        renderLeadHandover: (props) =>
          h(LeadHandoverModal, {
            session: props.session,
          onClose: props.onClose,
          onMoved: props.onMoved,
        }),
      renderCardDecision: (props) =>
        h(opts.approvals.CardDecision, { req: props.req, onDecided: props.onDecided }),
    },
    display: sessionDisplay,
    frame: {
      chatProject,
      renderSkillSuggestions: opts.renderSkillSuggestions,
      renderProjectMemory: opts.renderProjectMemory,
      useOpenWindows: usePanelWindows,
      useSessionsElsewhere,
      targetKey,
      openFilesRoot: opts.openFilesRoot,
      renderVcsRail: (props) => h(opts.vcs.VcsRail, props),
    },
  });
}
