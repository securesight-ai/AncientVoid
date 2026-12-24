/**
 * Verdrahtung des Hub-Abrufs: die Regeln (Takt, Frist, wann „getrennt“ gilt) stehen in
 * features/fleet/application/hub-poll.ts, hier hängen Client, Hub-Stand und Leitungen daran.
 */
import { useEffect } from "preact/hooks";
import { createHubPoll, type HubInterest } from "../features/fleet/application/hub-poll.ts";
import { wakeTails } from "../shared/session/ws.ts";
import { hubApi, type AdapterInfo, type AdapterUsage, type ApprovalRequest, type FleetHost, type SessionRecord } from "./api.ts";
import { classifyGateError, noteHubContact } from "./token-gate.ts";
import { EMPTY_HUB_STATUS, getHubStatus, publishHubStatus } from "./shell/hub-status.ts";

/** Takt mit sichtbarer Übersicht — eine Freigabe erscheint binnen rund 3 s. */
const ACTIVE_MS = 3000;

const hubPoll = createHubPoll<{ host: FleetHost; session: SessionRecord; approval: ApprovalRequest; adapter: AdapterInfo; usage: AdapterUsage }>({
  api: {
    fleet: hubApi.fleet,
    sessions: hubApi.sessions,
    approvals: (init) => hubApi.approvals("pending", init),
    adapters: hubApi.adapters,
    usage: hubApi.adapterUsage,
  },
  status: { get: getHubStatus, publish: publishHubStatus, reset: () => publishHubStatus(EMPTY_HUB_STATUS) },
  isUnreachable: (err) => classifyGateError(err) === "unreachable",
  noteContact: () => noteHubContact(),
  onRecovered: wakeTails,
});

export const retryHub = hubPoll.retry;
export const refreshHub = hubPoll.refresh;

/** Übersicht und Werkzeugseiten: voller Takt samt Adaptern. */
export const OVERVIEW_INTEREST: HubInterest = { everyMs: ACTIVE_MS, adapters: true };
/** Das eigene Nyx-Fenster zeigt wartende Anfragen im vollen Takt. */
export const NYX_INTEREST: HubInterest = { everyMs: ACTIVE_MS, adapters: false };
/** Eine offene Session braucht nur Verbindung, Flotte und wartende Anfragen — im ruhigen Takt. */
export const SHELL_INTEREST: HubInterest = { everyMs: 10_000, adapters: false };

export function useHubPoll(interest: HubInterest, active = true): void {
  useEffect(() => (active ? hubPoll.hold({ ...interest }) : undefined), [active, interest]);
}
