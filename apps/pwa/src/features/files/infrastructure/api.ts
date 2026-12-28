import type { CodeFile, DiagnosticsResult, FileMeta, FileRange, FileTextUpdate, FormatRequest, FormatResult, ProjectTrust, TreeListing } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { FilesApi } from "../application/ports.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(remote: string | null, path: string): string {
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

/** EPIC-P46 (ADR-0058), T112.100 aus shared/api.ts. Ein Client je Host, damit Effekte ihn als stabil sehen. */
export function createFilesApiFor(http: Http): (hostId: string | null | undefined) => FilesApi {
  const clients = new Map<string | null, FilesApi>();
  return (hostId) => {
    const remote = remoteHost(hostId) ?? null;
    let client = clients.get(remote);
    if (!client) clients.set(remote, (client = createClient(http, (path) => hostPath(remote, path))));
    return client;
  };
}

function createClient({ api, apiResponse }: Http, P: (path: string) => string): FilesApi {
  const at = (path: string) => `path=${encodeURIComponent(path)}`;
  return {
    codeTree: (target, path, offset = 0, ignored = false, init) => api<TreeListing>(P(`/api/code/tree?${target}&${at(path)}&offset=${offset}${ignored ? "&ignored=1" : ""}`), init),
    codeMeta: (target, path) => api<FileMeta>(P(`/api/code/meta?${target}&${at(path)}`)),
    codeRange: (target, path, opts) =>
      api<FileRange>(P(`/api/code/range?${target}&${at(path)}&offset=${opts.offset}${opts.length ? `&length=${opts.length}` : ""}&rev=${opts.rev}&as=${opts.as}${opts.encoding ? `&encoding=${opts.encoding}` : ""}`)),
    codeLine: (target, path, line, rev) => api(P(`/api/code/line?${target}&${at(path)}&line=${line}&rev=${rev}`)),
    codeFind: (target, path, q, from, rev, cs) => api(P(`/api/code/find?${target}&${at(path)}&q=${encodeURIComponent(q)}&from=${from}&rev=${rev}${cs ? "&cs=1" : ""}`)),
    codeFileAt: (target, path, sha) => api<CodeFile>(P(`/api/code/file?${target}&${at(path)}&sha=${encodeURIComponent(sha)}`)),
    codeArchive: (target, path) => api(P(`/api/code/archive?${target}&${at(path)}`)),
    codeOffice: (target, path) => api(P(`/api/code/office?${target}&${at(path)}`)),
    // Originalbytes als Object-URL — der Token bleibt im Header, nie in einer URL.
    codeRawUrl: async (target, path, rev) => {
      const res = await apiResponse(P(`/api/code/raw?${target}&${at(path)}&rev=${rev}`));
      if (!res.ok) throw new Error(res.status === 409 ? "Die Datei hat sich geändert — neu laden." : `${res.status}`);
      return URL.createObjectURL(await res.blob());
    },
    saveText: async (target, path, revision, text) => {
      const update: FileTextUpdate = { revision, text };
      await api<void>(P(`/api/code/file?${target}&${at(path)}`), { method: "PUT", body: JSON.stringify(update) });
    },
    formatText: (target, path, text, base) => {
      const draft: FormatRequest = { text, base };
      return api<FormatResult>(P(`/api/code/format?${target}&${at(path)}`), { method: "POST", body: JSON.stringify(draft) });
    },
    diagnosticsRun: (target, path) => api<DiagnosticsResult>(P(`/api/diagnostics/run?${target}&${at(path)}`), { method: "POST", body: "{}" }),
    diagnosticsTrust: (target) => api<ProjectTrust>(P(`/api/diagnostics/trust?${target}`)),
    diagnosticsSetTrust: (target, trusted) => api<ProjectTrust>(P(`/api/diagnostics/trust?${target}`), { method: "POST", body: JSON.stringify({ trusted }) }),
    fileFeedbackPreview: (sessionId, items) => api(P(`/api/sessions/${sessionId}/files/feedback/preview`), { method: "POST", body: JSON.stringify({ items }) }),
    fileFeedbackSend: (sessionId, items, operationId) => api(P(`/api/sessions/${sessionId}/files/feedback/send`), { method: "POST", body: JSON.stringify({ items, operationId }) }),
    projects: () => api(P("/api/projects")),
  };
}
