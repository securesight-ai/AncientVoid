import type { ComponentSearchResult, MockupWorktree } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { MockupsApiPort } from "../application/ports.ts";

/** EPIC-P99 (ADR-0144): Entwürfe — lesen, selbstenthaltende Ansicht, Entscheidung (T112.93 aus shared/api.ts). */
export function createMockupsHttpClient({ api, apiResponse, stamped }: Http): MockupsApiPort {
  return {
    projects: () => api("/api/projects"),
    mockupWorktrees: (project) => api<{ worktrees: MockupWorktree[] }>(`/api/mockups/worktrees?project=${encodeURIComponent(project)}`),
    mockups: (target) => stamped(`/api/mockups?${target}`),
    mockup: (id, target) => stamped(`/api/mockups/${encodeURIComponent(id)}?${target}`),
    mockupRender: async (id, target, path) => {
      const res = await apiResponse(`/api/mockups/${encodeURIComponent(id)}/render?${target}&path=${encodeURIComponent(path)}`);
      return { html: await res.text(), unresolved: Number(res.headers.get("x-mockup-unresolved") ?? 0) || 0, cachedAt: res.headers.get("X-AncientVoid-Cached-At") };
    },
    mockupComponents: (target, text) => api<ComponentSearchResult>(`/api/mockups/components?${target}&text=${encodeURIComponent(text)}`),
    mockupDecide: (id, target, body) => api(`/api/mockups/${encodeURIComponent(id)}/decision?${target}`, { method: "POST", body: JSON.stringify(body) }),
  };
}
