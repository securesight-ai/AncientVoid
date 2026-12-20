/**
 * EPIC-P10.5 (ADR-0030) und EPIC-P104 (ADR-0147): die HTTP-Aufrufe des Medien-Features.
 * Nach ADR-0146 gehört HTTP ins Feature (`infrastructure/api.ts`), nicht in die zentrale
 * `shared/api.ts`: diese Methoden sind von dort herausgelöst. Typen und Helfer kommen aus
 * `@ancientvoid/contracts`, HTTP mit Auth aus dem allowlisteten `shared/session`.
 */
import type { AttachmentRecord, MediaJob, MediaResult, MediaTab, PlayerPasteRecord, PlayerSource, PlayerStateResponse } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { MediaApiPort, MediaInfo, PlayerApiPort } from "../application/ports.ts";

/** Die Player-Brücke: Registry, Status, Befehle, Paste-Verlauf und die SSE-Kanäle. */
export const createPlayerApi = ({ api, token }: Http): PlayerApiPort => ({
  tabs: () => api<MediaTab[]>("/api/player/tabs"),
  status: () => api<PlayerStateResponse>("/api/player"),
  call: (op: string, params: Record<string, unknown> = {}) =>
    api<{ ok: boolean; result?: unknown }>("/api/player/call", { method: "POST", body: JSON.stringify({ op, params }) }),
  playSource: (source: PlayerSource) => api<{ ok: boolean }>("/api/player/source", { method: "POST", body: JSON.stringify(source) }),
  paste: (url: string) => api<{ ok: boolean; record: PlayerPasteRecord }>("/api/player/paste", { method: "POST", body: JSON.stringify({ url }) }),
  pastes: () => api<PlayerPasteRecord[]>("/api/player/pastes"),
  onEvents: (listener) => subscribeSse(`/api/player/events?token=${encodeURIComponent(token())}`, "player", () => listener()),
  onVisstream: (listener) => subscribeSse(`/api/player/visstream?token=${encodeURIComponent(token())}`, "visstream", (event) => listener(event.data)),
});

/** SSE-Abo; ohne EventSource (Tests, alte Browser) ein No-op. */
function subscribeSse(url: string, name: string, onMessage: (event: MessageEvent) => void): () => void {
  if (typeof EventSource === "undefined") return () => undefined;
  const source = new EventSource(url);
  source.addEventListener(name, (event) => onMessage(event as MessageEvent));
  return () => source.close();
}

/** Video-Analyse: Aufträge, Ergebnis, Schlüsselbild und der Anhang, der daraus wird. */
export const createMediaApi = ({ api, token }: Http): MediaApiPort => ({
  info: () => api<MediaInfo>("/api/media"),
  jobs: () => api<MediaJob[]>("/api/media/jobs"),
  result: (id: string) => api<MediaResult>(`/api/media/jobs/${id}/result`),
  create: (body: { url: string; allowCloud: boolean; language: string }) =>
    api<MediaJob>("/api/media/jobs", { method: "POST", body: JSON.stringify(body) }),
  upload: async (file: File, allowCloud: boolean, language: string): Promise<MediaJob> => {
    const res = await fetch(`/api/media/upload?allowCloud=${allowCloud ? 1 : 0}&language=${encodeURIComponent(language)}`, {
      method: "POST",
      headers: { "content-type": file.type || "application/octet-stream", "x-filename": encodeURIComponent(file.name), authorization: `Bearer ${token()}` },
      body: file,
    });
    const body = (await res.json().catch(() => ({}))) as MediaJob & { error?: string };
    if (!res.ok) throw new Error(body.error ?? `${res.status} ${res.statusText}`);
    return body;
  },
  cancel: (id: string) => api<MediaJob>(`/api/media/jobs/${id}/cancel`, { method: "POST", body: "{}" }),
  remove: (id: string) => api<{ ok: boolean }>(`/api/media/jobs/${id}`, { method: "DELETE" }),
  /** Ein Schlüsselbild als Object-URL (der Token bleibt im Header). */
  frameUrl: async (id: string, file: string): Promise<string> => {
    const res = await fetch(`/api/media/jobs/${id}/frames/${file}`, { headers: { authorization: `Bearer ${token()}` } });
    if (!res.ok) throw new Error(`${res.status}`);
    return URL.createObjectURL(await res.blob());
  },
  attachment: (id: string) => api<AttachmentRecord>(`/api/attachments/${id}`),
});
