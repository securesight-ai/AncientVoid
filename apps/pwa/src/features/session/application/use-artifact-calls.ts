import { useMemo } from "preact/hooks";
import type { ArtifactRef } from "@ancientvoid/contracts";
import type { SessionAwareApi } from "./ports.ts";

export type Ladestand = { status: "idle" | "loading" | "ok" | "missing" | "error"; url?: string; bytes?: number };

/** Die Aufrufe der Ergebnis-Karten (EPIC-P92): Laden, Herunterladen, Sichern — die Karte ruft nur diese, nie den Client. */
export function artifactCalls(api: SessionAwareApi) {
  return {
    /** Holt die Bytes einer Datei als Objekt-URL (Bild) und prüft sonst nur, ob sie noch da ist. */
    async load(target: string, artifact: ArtifactRef, hasThumb: boolean): Promise<Ladestand> {
      if (artifact.attachmentId) {
        const satz = await api.attachment(artifact.attachmentId);
        const url = hasThumb ? await api.attachmentUrl(artifact.attachmentId) : undefined;
        return { status: "ok", url, bytes: satz.bytes };
      }
      if (hasThumb) return { status: "ok", url: await api.toolImageBlobUrl(target, artifact.path) };
      return { status: "ok", bytes: (await api.codeMeta(target, artifact.path)).bytes };
    },
    /** URL der vollen Datei zum Herunterladen. */
    downloadUrl: (target: string, artifact: ArtifactRef) =>
      artifact.attachmentId ? api.attachmentUrl(artifact.attachmentId) : api.codeRawUrl(target, artifact.path, ""),
    save: (sessionId: string, path: string) => api.saveSessionArtifact(sessionId, path),
  };
}

export const useArtifactCalls = (api: SessionAwareApi) => useMemo(() => artifactCalls(api), [api]);
