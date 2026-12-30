import type { Http } from "../../../shared/session/http.ts";
import { clientId } from "../../../shared/session/device.ts";
import type { ApprovalRequest } from "@ancientvoid/contracts";
import type { ChatAck, ChatApi, ChatCreateInput, ChatHandoverDraft, ChatHandoverInput, ChatSessionView, ChatSteerInput } from "../application/ports.ts";
import type { ChatEvent } from "../domain/transcript.ts";

/**
 * Chat-Fassade WP3 — der Hub-Zugang der Chat-Fläche.
 *
 * Bestehende Routen, unveränderte Bodies: `GET /api/sessions`, `GET /api/sessions/:id`,
 * `GET …/events?afterSeq&limit`, `GET …/blobs/:hash`, `POST /api/sessions`,
 * `POST …/steer`, `POST …/stop`, `DELETE /api/sessions/:id`. Der Token steckt in einem Header, nie in einer URL, und ein
 * Fehler kommt als `ok:false` mit Grund zurück — die Fläche erfindet daraus keine Antwort.
 */

/** Die Sitzungszeile des Hubs, auf die Felder der Chat-Fläche reduziert. */
interface SessionRow {
  id: string;
  title?: string | null;
  project: string;
  adapter?: string | null;
  model?: string | null;
  permissionMode?: string | null;
  effort?: string | null;
  status: string;
  updatedAt: string;
  createdAt?: string;
  lastActivity?: { at?: string } | null;
  lastSeq?: number;
  archived?: boolean;
}

interface RawEvent {
  seq: number;
  ts: string;
  type: string;
  summary: string;
  payload: unknown;
  blobRef: string | null;
  endSeq?: number;
}

const viewOf = (row: SessionRow): ChatSessionView => ({
  id: row.id,
  title: row.title ?? null,
  status: row.status,
  project: row.project,
  adapter: row.adapter ?? null,
  model: row.model ?? null,
  permissionMode: row.permissionMode ?? null,
  effort: typeof row.effort === "string" ? row.effort : null,
  updatedAt: row.updatedAt,
  activityAt: typeof row.lastActivity?.at === "string" ? row.lastActivity.at : row.updatedAt,
  createdAt: row.createdAt ?? row.updatedAt,
  lastSeq: row.lastSeq ?? 0,
  archived: row.archived === true,
});

/** Ein Fehler des Hubs als ehrliche Quittung (HTTP-Status für 428/409 in der Fläche). */
function failed(err: unknown): ChatAck {
  const errAs = err as { status?: number; detail?: string; message?: string };
  return { ok: false, ...(errAs?.status !== undefined ? { status: errAs.status } : {}), detail: errAs?.detail ?? errAs?.message };
}

/** Ausgelagert ist nicht der Text, sondern das ganze Ereignis: `{ "text": "…", … }`. */
function textOfBlob(raw: string): string {
  try {
    const { text } = JSON.parse(raw) as { text?: unknown };
    return typeof text === "string" ? text : raw;
  } catch {
    return raw;
  }
}

interface ChatApiDeps {
  /** Der Zugang zum Hub; in Tests eine eingehängte Instanz. */
  http: Http;
}

export function createChatApi(deps: ChatApiDeps): ChatApi {
  const http = deps.http;

  return {
    async sessions(): Promise<ChatSessionView[]> {
      const rows = await http.api<SessionRow[]>("/api/sessions");
      return rows.map(viewOf);
    },

    async session(id: string): Promise<ChatSessionView | null> {
      try {
        return viewOf(await http.api<SessionRow>(`/api/sessions/${encodeURIComponent(id)}`));
      } catch (err) {
        if ((err as { status?: number })?.status === 404) return null;
        throw err;
      }
    },

    async events(id: string, afterSeq: number, limit: number): Promise<ChatEvent[]> {
      const rows = await http.api<RawEvent[]>(
        `/api/sessions/${encodeURIComponent(id)}/events?afterSeq=${afterSeq}&limit=${limit}`,
      );
      return rows.map((row) => ({
        seq: row.seq,
        ts: row.ts,
        sessionId: id,
        type: row.type,
        summary: row.summary ?? "",
        payload: (row.payload ?? {}) as Record<string, unknown>,
        blobRef: row.blobRef ?? null,
        ...(row.endSeq !== undefined ? { endSeq: row.endSeq } : {}),
      }));
    },

    async approvals(id: string): Promise<ApprovalRequest[]> {
      const rows = await http.api<ApprovalRequest[]>("/api/approvals?status=pending");
      return rows.filter((row) => row.sessionId === id);
    },

    async blob(id: string, hash: string): Promise<string | null> {
      try {
        const res = await http.apiResponse(`/api/sessions/${encodeURIComponent(id)}/blobs/${encodeURIComponent(hash)}`);
        return textOfBlob(await res.text());
      } catch {
        // K5: der Blob ist (noch) nicht da — die Fläche sagt „nicht vollständig geladen“.
        return null;
      }
    },

    async create(input: ChatCreateInput): Promise<ChatSessionView | ChatAck> {
      try {
        const row = await http.api<SessionRow>("/api/sessions", {
          method: "POST",
          body: JSON.stringify({
            adapter: input.adapter,
            project: input.project,
            prompt: input.prompt,
            // Der Chat arbeitet immer im eigenen Arbeitsort — nie im Checkout einer anderen Sitzung.
            workspaceMode: "worktree",
            ...(input.model ? { model: input.model } : {}),
            ...(input.permissionMode || input.effort ? { args: { ...(input.permissionMode ? { permissionMode: input.permissionMode } : {}), ...(input.effort ? { effort: input.effort } : {}) } } : {}),
            ...(input.attachmentIds.length > 0 ? { attachmentIds: [...input.attachmentIds] } : {}),
            ...(input.position ? { position: input.position } : {}),
          }),
        });
        return viewOf(row);
      } catch (err) {
        return failed(err);
      }
    },

    async steer(id: string, input: ChatSteerInput): Promise<ChatAck> {
      try {
        const ack = await http.api<{ ok?: boolean; detail?: string }>(`/api/sessions/${encodeURIComponent(id)}/steer`, {
          method: "POST",
          body: JSON.stringify({
            kind: "prompt",
            ...(input.text !== undefined ? { text: input.text } : {}),
            ...(input.attachmentIds && input.attachmentIds.length > 0 ? { attachmentIds: [...input.attachmentIds] } : {}),
            ...(input.queue !== undefined ? { queue: input.queue } : {}),
            ...(input.position !== undefined ? { position: input.position } : {}),
            clientId: clientId(),
          }),
        });
        return { ok: ack.ok !== false, ...(ack.detail !== undefined ? { detail: ack.detail } : {}) };
      } catch (err) {
        return failed(err);
      }
    },

    async handoverDraft(id: string): Promise<ChatHandoverDraft> {
      return http.api<ChatHandoverDraft>(`/api/sessions/${encodeURIComponent(id)}/handover`);
    },

    async handover(id: string, input: ChatHandoverInput): Promise<ChatSessionView | ChatAck> {
      try {
        return viewOf(await http.api<SessionRow>(`/api/sessions/${encodeURIComponent(id)}/handover`, {
          method: "POST",
          body: JSON.stringify({ ...input, ...(input.model === null ? {} : { model: input.model }) }),
        }));
      } catch (err) {
        return failed(err);
      }
    },

    async configure(id: string, input: { model?: string; permissionMode?: string; effort?: string | null }): Promise<ChatAck> {
      try {
        const ack = await http.api<{ ok?: boolean; detail?: string }>(`/api/sessions/${encodeURIComponent(id)}/steer`, {
          method: "POST",
          body: JSON.stringify({
            kind: "configure",
            ...(input.model !== undefined ? { model: input.model } : {}),
            ...(input.permissionMode !== undefined ? { permissionMode: input.permissionMode } : {}),
            // `null` ist eine Aussage: zurück auf den Standard des Modells.
            ...(input.effort !== undefined ? { effort: input.effort } : {}),
            clientId: clientId(),
          }),
        });
        return { ok: ack.ok !== false, ...(ack.detail !== undefined ? { detail: ack.detail } : {}) };
      } catch (err) {
        return failed(err);
      }
    },

    async stop(id: string): Promise<ChatAck> {
      try {
        await http.api<unknown>(`/api/sessions/${encodeURIComponent(id)}/stop`, { method: "POST", body: "{}" });
        return { ok: true };
      } catch (err) {
        return failed(err);
      }
    },

    async remove(id: string): Promise<ChatAck> {
      try {
        // Bestehende Hub-Route: 204 = gelöscht, 409 = sie läuft noch (der Grund kommt als Text).
        await http.apiResponse(`/api/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
        return { ok: true };
      } catch (err) {
        return failed(err);
      }
    },
  };
}

