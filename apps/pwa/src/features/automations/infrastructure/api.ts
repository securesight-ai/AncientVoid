import type {
  ActionDefinition,
  AutomationDefinition,
  AutomationHistoryEntry,
  AutomationInfo,
  AutomationPreview,
  ExternalJobsResponse,
  Swarm,
  SwarmStart,
} from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { AutomationProject, AutomationsApiPort, AutomationsClient } from "../application/ports.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

/** Aus shared/api.ts herausgelöst (T112.90). */
function clientFor(api: Http["api"], hostId: string | null): AutomationsClient {
  const P = (path: string) => hostPath(hostId, path);
  return {
    automationsScope: P("/api/automations"),
    automations: async () => (await api<{ automations: AutomationInfo[] }>(P("/api/automations"))).automations,
    automationActions: (project) => api<{ actions: ActionDefinition[] }>(P(`/api/automations/actions?project=${encodeURIComponent(project)}`)),
    automationPreview: (schedule) => api<AutomationPreview>(P(`/api/automations/preview?schedule=${encodeURIComponent(JSON.stringify(schedule))}`)),
    automationCreate: (definition, promptText) =>
      api<AutomationDefinition>(P("/api/automations"), { method: "POST", body: JSON.stringify({ definition, ...(promptText === undefined ? {} : { promptText }) }) }),
    automationHistory: async (id) =>
      (await api<{ history: AutomationHistoryEntry[] }>(P(`/api/automations/${encodeURIComponent(id)}/history`))).history,
    automationResolve: (id, claimKey, note) =>
      api<AutomationHistoryEntry>(P(`/api/automations/${encodeURIComponent(id)}/resolve`), { method: "POST", body: JSON.stringify({ claimKey, note }) }),
    automationRunNow: (id, generation) =>
      api<AutomationHistoryEntry>(P(`/api/automations/${encodeURIComponent(id)}/run-now`), { method: "POST", body: JSON.stringify({ generation }) }),
    automationSetEnabled: (id, enabled, generation) =>
      api<AutomationDefinition>(P(`/api/automations/${encodeURIComponent(id)}/enable`), { method: "POST", body: JSON.stringify({ enabled, generation }) }),
    automationDelete: (id) => api<{ deleted: string }>(P(`/api/automations/${encodeURIComponent(id)}`), { method: "DELETE" }),
    automationTemplate: (id) => api<SwarmStart>(P(`/api/automations/${encodeURIComponent(id)}/template`)),
    automationUpdate: (id, definition, promptText) =>
      api<AutomationDefinition>(P(`/api/automations/${encodeURIComponent(id)}`), { method: "PATCH", body: JSON.stringify({ definition, ...(promptText === undefined ? {} : { promptText }) }) }),
    externalJobs: () => api<ExternalJobsResponse>(P("/api/automations/external")),
    fleetHello: () => api<{ hostId: string; protocolVersion: number }>(P("/api/fleet/hello")),
    createSession: (body) =>
      api<{ id: string; hostId?: string }>(P("/api/sessions"), {
        method: "POST",
        body: JSON.stringify(body),
      }),
    adapters: () => api<{ id: string }[]>(P("/api/adapters")),
    projects: () => api<{ projects: AutomationProject[] }>(P("/api/projects")),
    swarmList: () => api<Swarm[]>(P("/api/swarms")),
  };
}

export function createAutomationsHttpClient({ api }: Http): AutomationsApiPort {
  return { forHost: (hostId) => clientFor(api, hostId) };
}
