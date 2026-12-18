import type {
  BrowserAction,
  BrowserFeedbackInput,
  BrowserPick,
  BrowserStatus,
  BrowserTestCase,
  BrowserTestRun,
} from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import { getToken } from "../../../shared/session/token.ts";
import type { BrowserClient } from "../application/ports.ts";

/** Feature-eigene Browser-HTTP (aus shared/api.ts herausgelöst, T112.81). */
export function createBrowserHttpClient({ api }: Http): BrowserClient {
  return {
    browserStatus: (id) => api<BrowserStatus>(`/api/sessions/${id}/browser`),
    browserOpen: (id, url) =>
      api<BrowserStatus>(`/api/sessions/${id}/browser/open`, {
        method: "POST",
        body: JSON.stringify(url ? { url } : {}),
      }),
    browserAction: (id, action: BrowserAction) =>
      api<BrowserStatus>(`/api/sessions/${id}/browser/action`, {
        method: "POST",
        body: JSON.stringify({ action }),
      }),
    browserClose: (id) =>
      api<BrowserStatus>(`/api/sessions/${id}/browser/close`, { method: "POST", body: "{}" }),
    browserFrame: async (id): Promise<string | null> => {
      const res = await fetch(`/api/sessions/${id}/browser/frame`, {
        headers: { authorization: `Bearer ${getToken()}` },
        cache: "no-store",
      });
      if (res.status === 204) return null;
      if (!res.ok) throw new Error(`${res.status}`);
      return URL.createObjectURL(await res.blob());
    },
    browserBlobUrl: async (path): Promise<string> => {
      const res = await fetch(path, { headers: { authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error(`${res.status}`);
      return URL.createObjectURL(await res.blob());
    },
    browserTests: (id) => api<{ runs: BrowserTestRun[] }>(`/api/sessions/${id}/browser/tests`),
    browserRunTest: (id, test: BrowserTestCase) =>
      api<BrowserTestRun>(`/api/sessions/${id}/browser/tests`, {
        method: "POST",
        body: JSON.stringify({ test }),
      }),
    browserAbortTest: (id, runId) =>
      api<{ ok: boolean }>(`/api/sessions/${id}/browser/tests/${runId}/abort`, {
        method: "POST",
        body: "{}",
      }),
    browserPick: (id, x, y) =>
      api<BrowserPick>(`/api/sessions/${id}/browser/pick`, {
        method: "POST",
        body: JSON.stringify({ x, y }),
      }),
    browserFeedbackPreview: (id, input: BrowserFeedbackInput) =>
      api<{ prompt: string; screenshot: boolean }>(`/api/sessions/${id}/browser/feedback/preview`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    browserFeedbackSend: (id, input: BrowserFeedbackInput) =>
      api<{ ok: boolean }>(`/api/sessions/${id}/browser/feedback/send`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
  };
}
