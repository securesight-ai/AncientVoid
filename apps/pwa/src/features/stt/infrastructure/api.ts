import type { SttStreamTicket } from "@ancientvoid/contracts";
import { api } from "../../../shared/session/http.ts";
import { getToken } from "../../../shared/session/token.ts";

/** T10.2 (ADR-0028): die Spracherkennung des Hubs (T112.95 aus shared/api.ts). */
export const hubApi = {
  stt: () => api<{ available: boolean; engine?: string; streaming?: boolean }>("/api/stt"),
  sttStreamTicket: () => api<SttStreamTicket>("/api/stt/stream-ticket", { method: "POST", body: "{}" }),
  sttStreamUrl: (ticket: string): string => {
    const path = `/api/stt/stream?ticket=${encodeURIComponent(ticket)}`;
    const url = new URL(path, window.location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.href;
  },
  transcribe: async (audio: Blob): Promise<{ text: string; engine: string; audioMs: number; latencyMs: number }> => {
    const res = await fetch("/api/stt", { method: "POST", headers: { "content-type": audio.type || "audio/webm", authorization: `Bearer ${getToken()}` }, body: audio });
    const body = (await res.json().catch(() => ({}))) as { text?: string; engine?: string; audioMs?: number; latencyMs?: number; error?: string };
    if (!res.ok) throw new Error(body.error ?? `${res.status} ${res.statusText}`);
    return body as { text: string; engine: string; audioMs: number; latencyMs: number };
  },
};
