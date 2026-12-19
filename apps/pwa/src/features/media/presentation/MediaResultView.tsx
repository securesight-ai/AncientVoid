import { t } from "../../../shared/i18n/index.ts";
import type { MediaJob, MediaResult } from "@ancientvoid/contracts";
import { formatTimestamp, timestampLink } from "@ancientvoid/contracts";
import { createPortal } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, Card } from "../../../shared/ui/index.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { useMediaFrame } from "../application/frame-context.ts";
import { NEW_SESSION_HASH, sessionHash, type HandOverTarget } from "../domain/hand-over-target.ts";
import { projectName } from "../domain/project-name.ts";
import { tMedia } from "../i18n.ts";

/**
 * EPIC-P10.5 (ADR-0030): das Ergebnis einer Video-Analyse — Schlüsselbilder,
 * Kapitel, Transkript und die Übergabe an eine Session. Darstellung der Analyse-Seite
 * (MediaAnalysePage.tsx); HTTP läuft über das Feature (ADR-0146).
 */
function Frame({ jobId, file, alt }: { jobId: string; file: string; alt: string }) {
  const mediaFrame = useMediaFrame();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    void mediaFrame.media
      .frameUrl(jobId, file)
      .then((u) => {
        url = u;
        setSrc(u);
      })
      .catch(() => setSrc(null));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [jobId, file]);
  return src ? <img class="media-frame-img" src={src} alt={alt} loading="lazy" /> : <span class="media-frame-img placeholder">{tMedia("media.image_loading")}</span>;
}

export function ResultView({ job, result, sessions }: { job: MediaJob; result: MediaResult; sessions: HandOverTarget[] }) {
  const mediaFrame = useMediaFrame();
  const [focus, setFocus] = useState<number | null>(null);
  const [focusFrameIndex, setFocusFrameIndex] = useState<number | null>(null);
  // Esc gehört dem Vollbild allein: der Capture-Listener läuft vor der
  // Shortcut-Registry, preventDefault hält tool.close auf (wie AccentPicker).
  useEffect(() => {
    if (focusFrameIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setFocusFrameIndex(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [focusFrameIndex]);
  const [target, setTarget] = useState("new");
  const transcript = useRef<HTMLDivElement>(null);
  const jump = (ms: number) => {
    const link = timestampLink(result.url, ms);
    if (link) window.open(link, "_blank", "noopener");
    // Also show the place in the transcript (for files the only way).
    // The nearest line: a chapter often starts a moment before its sentence.
    let idx = 0;
    result.transcript.forEach((s, i) => {
      if (Math.abs(s.startMs - ms) < Math.abs(result.transcript[idx]!.startMs - ms)) idx = i;
    });
    setFocus(result.transcript.length ? idx : null);
    setTimeout(() => transcript.current?.querySelector(".media-line.focus")?.scrollIntoView({ block: "center", behavior: "smooth" }), 0);
  };
  const use = async () => {
    if (!job.resultAttachmentId) return;
    const record = await mediaFrame.media.attachment(job.resultAttachmentId);
    mediaFrame.handOver(target, record);
    location.hash = target === "new" ? NEW_SESSION_HASH : sessionHash(target);
  };
  const Stamp = ({ ms }: { ms: number }) => (
    <button type="button" class="media-stamp" onClick={() => jump(ms)} title={result.url ? "Im Video öffnen" : "Im Transkript zeigen"}>
      {formatTimestamp(ms)}
    </button>
  );
  // Ein Bindestrich im Hostnamen (CI-Runner) ist kein fremder Host. Fremd ist,
  // was nicht dieser Hub ist — dieselbe Regel wie remoteHost().
  const local = sessions.filter((s) => remoteHost(s.hostId) === null);
  const focusFrame = focusFrameIndex !== null ? (result.frames[focusFrameIndex] ?? null) : null;
  return (
    <div class="media-result">
      <Card class="media-use">
        <label class="dim" for="media-target">
          {tMedia("media.use_as_attachment")}
        </label>
        <div class="row" style="gap: 8px; flex-wrap: wrap">
          <select id="media-target" value={target} onChange={(e) => setTarget((e.target as HTMLSelectElement).value)} aria-label={tMedia("media.target_session")}>
            <option value="new">{tMedia("media.new_session")}</option>
            {local.slice(0, 20).map((s) => (
              <option key={s.id} value={s.id}>
                {(s.title ?? projectName(s.project) ?? s.id).slice(0, 50)} · {s.adapter}
              </option>
            ))}
          </select>
          <Button disabled={!job.resultAttachmentId} onClick={() => void use()} variant="primary">
            {tMedia("media.use_in_session")}
          </Button>
        </div>
      </Card>
      {result.summary && (
        <section>
          <h3>{t("approvals.summary")}</h3>
          <p>{result.summary}</p>
          {result.keyPoints.length > 0 && (
            <ul>
              {result.keyPoints.map((k) => (
                <li key={k}>{k}</li>
              ))}
            </ul>
          )}
          <div class="dim">{t("common.word_of")} {result.summaryVia}</div>
        </section>
      )}
      {result.chapters.length > 0 && (
        <section>
          <h3>{tMedia("media.chapters")}</h3>
          <ol class="media-chapters">
            {result.chapters.map((c) => (
              <li key={c.startMs}>
                <Stamp ms={c.startMs} /> <strong>{c.title}</strong> <span class="dim">{c.summary}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {result.frames.length > 0 && (
        <section>
          <h3>{tMedia("media.keyframes")}{result.frames.length})</h3>
          <div class="media-frames">
            {result.frames.map((f, i) => (
              <figure key={f.file} class="media-frame">
                <button type="button" class="media-frame-open" aria-label={`Bild bei ${formatTimestamp(f.atMs)} Vollbild öffnen`} onClick={() => setFocusFrameIndex(i)}>
                  <Frame jobId={job.id} file={f.file} alt={`Bild bei ${formatTimestamp(f.atMs)}`} />
                </button>
                <figcaption>
                  <Stamp ms={f.atMs} />
                  {f.description && <div class="media-desc">{tMedia("media.description_open")}{f.via ?? "Modell"}{tMedia("media.may_err")} {f.description}</div>}
                  {f.ocr && <div class="media-ocr">{tMedia("media.text_in_image")} {f.ocr.slice(0, 300)}</div>}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      {result.notes.length > 0 && (
        <section >
          {result.notes.map((n) => (
            <div key={n} class="dim">
              ⓘ {n}
            </div>
          ))}
        </section>
      )}
      <section>
        <h3>{tMedia("media.transcript")} {result.transcriptVia ? <span class="dim">· {result.transcriptVia}</span> : null}</h3>
        <div class="media-transcript" ref={transcript}>
          {result.transcript.length === 0 && <div class="dim">{tMedia("media.no_transcript")}</div>}
          {result.transcript.map((s, i) => (
            <div key={i} class={`media-line ${focus === i ? "focus" : ""}`}>
              <Stamp ms={s.startMs} /> {s.text}
            </div>
          ))}
        </div>
      </section>
    {focusFrame &&
      // Ins <body>, wie der Datei-Betrachter: das Overlay liegt über allen Flächebenen.
      createPortal(
        <div class="media-lightbox" data-testid="media-lightbox" onClick={() => setFocusFrameIndex(null)}>
          <figure onClick={(e) => e.stopPropagation()}>
            <Frame jobId={job.id} file={focusFrame.file} alt={`Bild bei ${formatTimestamp(focusFrame.atMs)}`} />
            <figcaption>{tMedia("media.image_at")} {formatTimestamp(focusFrame.atMs)}</figcaption>
            <Button onClick={() => setFocusFrameIndex(null)}>
              {t("common.close")}
            </Button>
          </figure>
        </div>,
        document.body,
      )}
    </div>
  );
}
