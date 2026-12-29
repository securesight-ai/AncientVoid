import type { ArtifactRef } from "@ancientvoid/contracts";
import type { SessionAwareApi } from "../application/ports.ts";
import { useArtifactCard } from "../application/use-artifact-card.ts";
import { useArtifactLightbox } from "../application/use-artifact-lightbox.ts";
import { artifactGlyph } from "../domain/artifact-kind.ts";
import type { ArtifactsItem } from "../domain/turns.ts";
import { sessionAttachmentHash } from "../domain/session-link.ts";
import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


/**
 * EPIC-P92 (ADR-0130): Die Ergebnisse eines Zugs als Karten unter der Antwort — Glyphe oder
 * Miniatur, Öffnen, Herunterladen. Bytes kommen erst, wenn die Karte sichtbar ist (K2); alles
 * ist passiv (Bilder als <img>), Namen sind Text, nie Markup.
 */

function ArtifactCard({ api, artifact, target, sessionId, saveError, onOpen, release }: { api: SessionAwareApi; artifact: ArtifactRef; target: string; sessionId: string; saveError?: string; onOpen: (artifact: ArtifactRef, url: string | null) => void; release: (url: string) => void }) {
  const sessionFrame = useSessionFrame();
  const { root, stand, busy, fehler, gesichert, sichern, offline, download, open, save } = useArtifactCard(api, artifact, target, sessionId, onOpen, release);
  const weg = stand.status === "missing";
  const dauerhaft = gesichert ?? artifact.attachmentId ?? null;
  return (
    <div ref={root} class={`artifact-card${weg ? " missing" : ""}`} data-testid="artifact-card" data-path={artifact.path}>
      <button type="button" class="artifact-card-thumb" onClick={() => void open()} aria-label={`${tSession("session.artifacts_open")}: ${artifact.name}`} disabled={weg}>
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
          <button type="button" class="link-btn" onClick={() => void open()}>
            {tSession("session.artifacts_open")}
          </button>
          <button type="button" class="link-btn" onClick={() => void download()} disabled={busy}>
            {tSession("session.artifacts_download")}
          </button>
          {!dauerhaft && !saveError ? (
            <button type="button" class="link-btn" onClick={() => void save()} disabled={sichern === "laeuft"} data-testid="artifact-save">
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
  const lightbox = useArtifactLightbox();
  const oeffnen = (artifact: ArtifactRef, url: string | null) => {
    if (url) {
      lightbox.show(artifact, url);
      return;
    }
    if (artifact.attachmentId) {
      location.hash = sessionAttachmentHash(sessionId, artifact.attachmentId, hostId);
      return;
    }
    onOpenFile?.(artifact.path);
  };
  return (
    // P0062: die Zeile klappt wie ein Abschnitt — am Handy nimmt sie sonst den halben Bildschirm.
    <details class="artifacts-row" open data-testid="artifacts-row" data-seq={item.seq}>
      <summary class="artifacts-title dim">{tSession("session.artifacts_title")} · {item.refs.length + item.omitted}</summary>
      <div class="artifacts-cards">
        {item.refs.map((artifact) => (
          <ArtifactCard key={artifact.path} api={api} artifact={artifact} target={target} sessionId={sessionId} saveError={item.saveErrors[artifact.path]} onOpen={oeffnen} release={lightbox.release} />
        ))}
      </div>
      {item.omitted > 0 ? (
        <button type="button" class="link-btn" onClick={() => onOpenFile?.()}>
          {tSession("session.artifacts_more", { count: item.omitted })}
        </button>
      ) : null}
      {item.reason ? <span class="dim artifacts-note">{tSession("session.artifacts_reason", { reason: item.reason })}</span> : null}
      {lightbox.shown && <ArtifactLightbox artifact={lightbox.shown.artifact} url={lightbox.shown.url} onClose={lightbox.close} />}
    </details>
  );
}
