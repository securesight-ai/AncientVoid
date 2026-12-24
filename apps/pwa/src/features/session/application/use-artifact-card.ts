import { useEffect, useRef, useState } from "preact/hooks";
import type { ArtifactRef } from "@ancientvoid/contracts";
import { artifactHasThumb } from "../domain/artifact-kind.ts";
import { tSession } from "../i18n.ts";
import type { SessionAwareApi } from "./ports.ts";
import { useOnline } from "./use-online.ts";

export type Ladestand = { status: "idle" | "loading" | "ok" | "missing" | "error"; url?: string; bytes?: number };

/** Holt die Bytes einer Datei als Objekt-URL (Bild) und prüft sonst nur, ob sie noch da ist. */
export async function loadArtifact(api: SessionAwareApi, target: string, artifact: ArtifactRef, hasThumb: boolean): Promise<Ladestand> {
  if (artifact.attachmentId) {
    const satz = await api.attachment(artifact.attachmentId);
    const url = hasThumb ? await api.attachmentUrl(artifact.attachmentId) : undefined;
    return { status: "ok", url, bytes: satz.bytes };
  }
  if (hasThumb) return { status: "ok", url: await api.toolImageBlobUrl(target, artifact.path) };
  return { status: "ok", bytes: (await api.codeMeta(target, artifact.path)).bytes };
}

/** URL der vollen Datei zum Herunterladen. */
export const artifactDownloadUrl = (api: SessionAwareApi, target: string, artifact: ArtifactRef) =>
  artifact.attachmentId ? api.attachmentUrl(artifact.attachmentId) : api.codeRawUrl(target, artifact.path, "");

function istWeg(err: unknown): boolean {
  return err instanceof Error && /404|unknown attachment|not found/.test(err.message);
}

/**
 * Eine Ergebnis-Karte (EPIC-P92, ADR-0130): Bytes kommen erst, wenn die Karte in den Sichtbereich rückt (K2) —
 * `root` gehört an ihr Element. `open` und `download` melden Fehler als Text, `save` sichert die Datei als
 * Anhang der Sitzung. Objekt-URLs, die die Karte nicht mehr zeigt, gehen an `release`. Der Stand der Sicherung ist lokal; das Folgeereignis aus dem Strom rüstet den Verweis ohnehin auf.
 */
export function useArtifactCard(api: SessionAwareApi, artifact: ArtifactRef, target: string, sessionId: string, onOpen: (artifact: ArtifactRef, url: string | null) => void, release: (url: string) => void) {
  const root = useRef<HTMLDivElement>(null);
  const [stand, setStand] = useState<Ladestand>({ status: "idle" });
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState("");
  const [gesichert, setGesichert] = useState<string | null>(artifact.attachmentId ?? null);
  const [sichern, setSichern] = useState<"" | "laeuft">("");
  const offline = !useOnline();

  /** Nur der jüngste Abruf zählt; seine URL löst die gezeigte ab. */
  const abruf = useRef(0);
  const gezeigt = useRef<string | null>(null);
  const zeige = (next: Ladestand) => {
    if (gezeigt.current) release(gezeigt.current);
    gezeigt.current = next.url ?? null;
    setStand(next);
  };
  const anfordern = async (): Promise<string | null> => {
    const mein = ++abruf.current;
    setStand((s) => ({ ...s, status: "loading" }));
    try {
      const erg = await loadArtifact(api, target, artifact, artifactHasThumb(artifact));
      if (mein !== abruf.current) {
        if (erg.url) release(erg.url);
        return null;
      }
      zeige(erg);
      return erg.url ?? null;
    } catch (err) {
      if (mein === abruf.current) zeige({ status: istWeg(err) ? "missing" : "error" });
      return null;
    }
  };
  useEffect(
    () => () => {
      abruf.current = -1;
      if (gezeigt.current) release(gezeigt.current);
      gezeigt.current = null;
    },
    [],
  );

  // Erst laden, wenn die Karte in den Sichtbereich rückt — 12 Karten laden nicht 12 Dateien ins Leere.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      void anfordern();
      return;
    }
    const io = new IntersectionObserver(
      (treffer) => {
        if (treffer.some((e) => e.isIntersecting)) {
          io.disconnect();
          void anfordern();
        }
      },
      { rootMargin: "240px" },
    );
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, target, artifact.path, artifact.attachmentId]);

  const download = async (): Promise<void> => {
    setBusy(true);
    setFehler("");
    try {
      const url = await artifactDownloadUrl(api, target, artifact);
      const a = document.createElement("a");
      a.href = url;
      a.download = artifact.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setFehler(tSession("session.artifacts_failed"));
    } finally {
      setBusy(false);
    }
  };

  const open = async (): Promise<void> => {
    if (!artifactHasThumb(artifact)) {
      onOpen(artifact, null);
      return;
    }
    const url = stand.url ?? (stand.status === "ok" || stand.status === "error" || stand.status === "missing" ? null : await anfordern());
    if (url) onOpen(artifact, url);
    else setFehler(tSession("session.artifacts_failed"));
  };

  const save = async (): Promise<void> => {
    setSichern("laeuft");
    setFehler("");
    try {
      const res = await api.saveSessionArtifact(sessionId, artifact.path);
      if (res.ok && res.attachmentId) setGesichert(res.attachmentId);
      else setFehler(res.detail ?? tSession("session.artifacts_save_failed_unknown"));
    } catch {
      setFehler(tSession("session.artifacts_save_failed_unknown"));
    } finally {
      setSichern("");
    }
  };

  return { root, stand, busy, fehler, gesichert, sichern, offline, download, open, save };
}
