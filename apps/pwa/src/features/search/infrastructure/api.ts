import type { UnifiedSearchResponse } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { ProjectFile, SearchApiPort, SearchClient, SearchInput } from "../application/ports.ts";
import type { ProjectDoc } from "../domain/docs.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

/** Kopie aus shared/api.ts searchQuery (EPIC-P112 T112.89). */
function searchQuery(input: SearchInput): string {
  const p = new URLSearchParams();
  p.set("q", input.q);
  if (input.project) p.set("project", input.project);
  if (input.sessionProject) p.set("sessionProject", input.sessionProject);
  if (input.allProjects) p.set("allProjects", "1");
  if (input.hubs) p.set("hubs", "1");
  if (input.scope && input.scope !== "all") p.set("scope", input.scope);
  if (input.roles && input.roles.length) p.set("roles", input.roles.join(","));
  if (input.limit) p.set("limit", String(input.limit));
  if (input.offset) p.set("offset", String(input.offset));
  return p.toString();
}

function clientFor(api: Http["api"], hostId: string | null): SearchClient {
  const P = (path: string) => hostPath(hostId, path);
  return {
    searchAll: (input) => api<UnifiedSearchResponse>(P(`/api/search/all?${searchQuery(input)}`)),
    searchDocs: (project) => api<{ docs: ProjectDoc[] }>(P(`/api/search/docs?project=${encodeURIComponent(project)}`)),
    searchFile: (project, path) => api<ProjectFile>(P(`/api/search/file?project=${encodeURIComponent(project)}&path=${encodeURIComponent(path)}`)),
  };
}

export function createSearchHttpClient({ api }: Http): SearchApiPort {
  return { forHost: (hostId) => clientFor(api, hostId) };
}
