import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { Swarm, SwarmStart } from "@ancientvoid/contracts";
import type {
  SwarmAdapterInfo,
  SwarmApiPort,
  SwarmClient,
  SwarmProject,
} from "../application/ports.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null | undefined, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

function clientFor(api: Http["api"], hostId?: string | null): SwarmClient {
  const P = (path: string) => hostPath(hostId, path);
  return {
    swarmsScope: P("/api/swarms"),
    swarmList: () => api<Swarm[]>(P("/api/swarms")),
    swarmStart: (input: SwarmStart) =>
      api<Swarm>(P("/api/swarms"), { method: "POST", body: JSON.stringify(input) }),
    swarmAnswer: (id, gateId, label) =>
      api<Swarm>(P(`/api/swarms/${encodeURIComponent(id)}/answer`), {
        method: "POST",
        body: JSON.stringify({ gateId, label }),
      }),
    swarmCancel: (id, reason) =>
      api<Swarm>(P(`/api/swarms/${encodeURIComponent(id)}/cancel`), {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    swarmArchive: (id, archived) =>
      api<Swarm>(P(`/api/swarms/${encodeURIComponent(id)}/archive`), {
        method: "POST",
        body: JSON.stringify({ archived }),
      }),
    swarmDelete: (id) =>
      api<void>(P(`/api/swarms/${encodeURIComponent(id)}`), { method: "DELETE", body: "{}" }),
    skills: project => api(P(`/api/skills?project=${encodeURIComponent(project)}`)),
    adapterModels: id => api(P(`/api/adapters/${encodeURIComponent(id)}/models`)),
    adapters: () => api<SwarmAdapterInfo[]>(P("/api/adapters")),
    projects: () => api<{ projects: SwarmProject[] }>(P("/api/projects")),
  };
}

/** Feature-eigene Swarm-HTTP (aus shared/api.ts herausgelöst, T112.85). */
export function createSwarmHttpClient({ api }: Http): SwarmApiPort {
  return { forHost: (hostId) => clientFor(api, hostId) };
}
