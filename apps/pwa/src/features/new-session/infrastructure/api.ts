import type { Http } from "../../../shared/session/http.ts";
import { getToken } from "../../../shared/session/token.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { NewSessionApiPort, NewSessionClient } from "../application/ports.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

const post = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });

/** Die Aufrufe des Formulars für einen Host (T112.92, aus shared/api.ts gelöst). */
function clientFor(api: Http["api"], hostId: string | null): NewSessionClient {
  const P = (path: string) => hostPath(hostId, path);
  return {
    adapters: () => api(P("/api/adapters")),
    projects: () => api(P("/api/projects")),
    createProject: (name) => api(P("/api/projects"), post({ name })),
    adapterModels: (id) => api(P(`/api/adapters/${encodeURIComponent(id)}/models`)),
    onboardLoop: async (id, body) => {
      const res = await fetch(P(`/api/loops/${encodeURIComponent(id)}/onboard`), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${getToken()}` },
        body: JSON.stringify(body),
      });
      const out = (await res.json().catch(() => null)) as ({ ok?: unknown; error?: string } & Awaited<ReturnType<NewSessionClient["onboardLoop"]>>) | null;
      if (out && typeof out.ok === "boolean") return out;
      return { ok: false, detail: out?.error ?? `${res.status} ${res.statusText}`, options: {} };
    },
    factoryStart: (body) => api(P("/api/factory/start"), post(body)),
    createSession: (body) => api(P("/api/sessions"), post(body)),
    workspacePreview: (project) => api(P(`/api/workspace/preview?project=${encodeURIComponent(project)}`)),
    customModels: () => api(P("/api/models/custom")),
    addCustomModel: (body) => api(P("/api/models/custom"), post(body)),
    removeCustomModel: (id) => api(P(`/api/models/custom?id=${encodeURIComponent(id)}`), { method: "DELETE" }),
    addPiProvider: (adapterId, body) => api(P(`/api/adapters/${encodeURIComponent(adapterId)}/provider`), post(body)),
  };
}

export function createNewSessionHttpClient({ api }: Http): NewSessionApiPort {
  return { forHost: (hostId) => clientFor(api, hostId) };
}
