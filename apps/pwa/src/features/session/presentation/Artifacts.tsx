import type { ArtifactRef } from "@ancientvoid/contracts";
import { useEffect, useRef, useState } from "preact/hooks";
import type { SessionAwareApi } from "../application/ports.ts";
import type { ArtifactsItem } from "../domain/turns.ts";
import { sessionAttachmentHash } from "../domain/session-link.ts";
import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


/**
 * EPIC-P92 (ADR-0130): Die Ergebnisse eines Zugs als Karten unter der Antwort — Glyphe oder
 * Miniatur, Öffnen, Herunterladen. Bytes kommen erst, wenn die Karte sichtbar ist (K2); alles
 * ist passiv (Bilder als <img>), Namen sind Text, nie Markup.
 */

const GLYPH: readonly [RegExp, string][] = [
  [/^(zip|jar|whl|apk|tar|gz|tgz|7z)$/, "🗜️"],
  [/^(xlsx|ods|csv|tsv)$/, "📊"],
  [/^(pptx|odp)$/, "📽️"],
  [/^(md|markdown)$/, "📝"],
  [/^(html|htm)$/, "🌐"],
  [/^(json|yaml|yml)$/, "🧾"],
  [/^ipynb$/, "🗒️"],
  [/^(mmd|mermaid)$/, "🔀"],
  [/^(docx|odt|txt|rtf|adoc)$/, "📄"],
];

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function artifactGlyph(ref: ArtifactRef): string {
  const ext = extensionOf(ref.name);
  const hit = GLYPH.find(([re]) => re.test(ext));
  if (hit) return hit[1];
  if (ref.family === "image") return "🖼️";
  if (ref.family === "pdf") return "📕";
  if (ref.family === "audio") return "🎧";
  if (ref.family === "video") return "🎬";
  return "📎";
}

/** Miniatur nur für Passives: Bilder und SVG als <img>. HTML, Mermaid und alles andere öffnet erst der Betrachter. */
export function artifactHasThumb(ref: ArtifactRef): boolean {
  return ref.family === "image" || extensionOf(ref.name) === "svg";
}

type Ladestand = { status: "idle" | "loading" | "ok" | "missing" | "error"; url?: string; bytes?: number };

/** Holt die Bytes einer Datei als Objekt-URL (Bild) und prüft sonst nur, ob sie noch da ist. */
async function laden(api: SessionAwareApi, target: string, artifact: ArtifactRef): Promise<Ladestand> {
  if (artifact.attachmentId) {
    const satz = await api.attachment(artifact.attachmentId);
    const url = artifactHasThumb(artifact) ? await api.attachmentUrl(artifact.attachmentId) : undefined;
    return { status: "ok", url, bytes: satz.bytes };
  }
  if (artifactHasThumb(artifact)) return { status: "ok", url: await api.toolImageBlobUrl(target, artifact.path) };
  return { status: "ok", bytes: (await api.codeMeta(target, artifact.path)).bytes };
}

function istWeg(err: unknown): boolean {
  return err instanceof Error && /404|unknown attachment|not found/.test(err.message);
}

function ArtifactCard({ api, artifact, target, sessionId, saveError, onOpen }: { api: SessionAwareApi; artifact: ArtifactRef; target: string; sessionId: string; saveError?: string; onOpen: (artifact: ArtifactRef, url: string | null) => void }) {
  const sessionFrame = useSessionFrame();
  const root = useRef<HTMLDivElement>(null);
  const [stand, setStand] = useState<Ladestand>({ status: "idle" });
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState("");
  // Lokaler Stand der Sicherung; das Folgereignis aus dem Strom rüstet den Verweis ohnehin auf.
  const [gesichert, setGesichert] = useState<string | null>(artifact.attachmentId ?? null);
  const [sichern, setSichern] = useState<"" | "laeuft">("");
  const [offline, setOffline] = useState(typeof navigator === "undefined" ? false : !navigator.onLine);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const anfordern = async (): Promise<string | null> => {
    setStand((s) => ({ ...s, status: "loading" }));
    try {
      const erg = await laden(api, target, artifact);
      setStand(erg);
      return erg.url ?? null;
    } catch (err) {
      setStand({ status: istWeg(err) ? "missing" : "error" });
      return null;
    }
  };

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

  const herunterladen = async () => {
    setBusy(true);
    setFehler("");
    try {
      const url = artifact.attachmentId ? await api.attachmentUrl(artifact.attachmentId) : await api.codeRawUrl(target, artifact.path, "");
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

  const oeffnen = async () => {
    if (!artifactHasThumb(artifact)) {
      onOpen(artifact, null);
      return;
    }
    const url = stand.url ?? (stand.status === "ok" || stand.status === "error" || stand.status === "missing" ? null : await anfordern());
    if (url) onOpen(artifact, url);
    else setFehler(tSession("session.artifacts_failed"));
  };

  const speichern = async () => {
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

  const weg = stand.status === "missing";
  const dauerhaft = gesichert ?? artifact.attachmentId ?? null;
  return (
    <div ref={root} class={`artifact-card${weg ? " missing" : ""}`} data-testid="artifact-card" data-path={artifact.path}>
      <button type="button" class="artifact-card-thumb" onClick={() => void oeffnen()} aria-label={`${tSession("session.artifacts_open")}: ${artifact.name}`} disabled={weg}>
        {stand.url ? (
          <img src={stand.url} alt="" loading="lazy" decoding="async" />
        ) : (
          <span class="artifact-card-glyph" aria-hidden="true">
            {stand.status === "loading" ? "…" : weg ? "⚠︎" : artifactGlyph(artifact)}
          </span>
        )}
      </button>
      <span class="artifact-card-name" title={artifact.path}>
        {artifact.name}
      </span>
      <span class="artifact-card-meta dim">{sessionFrame.files.formatBytes(stand.bytes ?? artifact.bytes)}</span>
      {weg ? <span class="artifact-card-note">{tSession("session.artifacts_missing")}</span> : null}
      {offline && !weg ? <span class="artifact-card-note dim">{tSession("session.artifacts_offline")}</span> : null}
      {stand.status === "error" ? <span class="artifact-card-note">{tSession("session.artifacts_failed")}</span> : null}
      {fehler ? <span class="artifact-card-note">{fehler}</span> : null}
      {saveError && !dauerhaft ? <span class="artifact-card-note dim">{tSession("session.artifacts_save_failed", { reason: saveError })}</span> : null}
      {dauerhaft ? <span class="artifact-card-note dim" data-testid="artifact-saved">{tSession("session.artifacts_saved")}</span> : null}
      {!weg && (
        <span class="artifact-card-actions">
          <button type="button" class="link-btn" onClick={() => void oeffnen()}>
            {tSession("session.artifacts_open")}
          </button>
          <button type="button" class="link-btn" onClick={() => void herunterladen()} disabled={busy}>
            {tSession("session.artifacts_download")}
          </button>
          {!dauerhaft && !saveError ? (
            <button type="button" class="link-btn" onClick={() => void speichern()} disabled={sichern === "laeuft"} data-testid="artifact-save">
              {sichern === "laeuft" ? tSession("session.artifacts_saving") : tSession("session.artifacts_save")}
            </button>
          ) : null}
        </span>
      )}
    </div>
  );
}

function ArtifactLightbox({ artifact, url, onClose }: { artifact: ArtifactRef; url: string; onClose: () => void }) {
  const sessionFrame = useSessionFrame();
  return sessionFrame.attachments.renderLightbox({
    title: artifact.name,
    meta: sessionFrame.files.formatBytes(artifact.bytes),
    onClose,
    download: { href: url, name: artifact.name },
    children: <img src={url} alt={artifact.name} data-testid="artifact-lightbox-img" />,
  });
}

/** Die Zeile „Ergebnisse" unter der Antwort. `onOpenFile` öffnet den Datei-Tab der Session (ohne Pfad: nur den Tab). */
export function ArtifactCards({ item, sessionId, hostId, onOpenFile }: { item: ArtifactsItem; sessionId: string; hostId?: string | null; onOpenFile?: (path?: string) => void }) {
  const sessionFrame = useSessionFrame();
  const api = sessionFrame.sessionApiFor(hostId);
  const target = `session=${encodeURIComponent(sessionId)}`;
  const [offen, setOffen] = useState<{ artifact: ArtifactRef; url: string } | null>(null);
  const oeffnen = (artifact: ArtifactRef, url: string | null) => {
    if (url) {
      setOffen({ artifact, url });
      return;
    }
    if (artifact.attachmentId) {
      location.hash = sessionAttachmentHash(sessionId, artifact.attachmentId, hostId);
      return;
    }
    onOpenFile?.(artifact.path);
  };
  return (
    <div class="artifacts-row" data-testid="artifacts-row" data-seq={item.seq}>
      <span class="artifacts-title dim">{tSession("session.artifacts_title")}</span>
      <div class="artifacts-cards">
        {item.refs.map((artifact) => (
          <ArtifactCard key={artifact.path} api={api} artifact={artifact} target={target} sessionId={sessionId} saveError={item.saveErrors[artifact.path]} onOpen={oeffnen} />
        ))}
      </div>
      {item.omitted > 0 ? (
        <button type="button" class="link-btn" onClick={() => onOpenFile?.()}>
          {tSession("session.artifacts_more", { count: item.omitted })}
        </button>
      ) : null}
      {item.reason ? <span class="dim artifacts-note">{tSession("session.artifacts_reason", { reason: item.reason })}</span> : null}
      {offen && <ArtifactLightbox artifact={offen.artifact} url={offen.url} onClose={() => setOffen(null)} />}
    </div>
  );
}
