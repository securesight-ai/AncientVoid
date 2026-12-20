import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import type { MediaJob, MediaResult } from "@ancientvoid/contracts";
import { formatTimestamp, MEDIA_STEP_LABELS, MEDIA_STEPS } from "@ancientvoid/contracts";
import type { MediaInfo } from "../application/ports.ts";
import { useMediaFrame } from "../application/frame-context.ts";
import type { HandOverTarget } from "../domain/hand-over-target.ts";
import { ResultView } from "./MediaResultView.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { deviceSession } from "../../../shared/session/device.ts";
import { tMedia } from "../i18n.ts";

/**
 * EPIC-P10.5 (ADR-0030): a video becomes material for a session. Link or
 * file in; steps with progress; transcript, key frames, chapters and a
 * summary out — and one tap hands the result to a session.
 */
const STATUS_TEXT: Record<MediaJob["status"], string> = { queued: "wartet", running: "läuft", done: "fertig", failed: "fehlgeschlagen", cancelled: "abgebrochen" };
const SELECTED = "ancientvoid.mediaJob";

const STEP_ICON: Record<string, string> = { pending: "·", running: "…", done: "✓", skipped: "–", failed: "✗" };
function StepList({ job }: { job: MediaJob }) {
  return (
    <ol class="media-steps">
      {MEDIA_STEPS.map((s) => {
        const st = job.steps[s];
        // Jobs aus Zeiten vor einem Step kennen diesen nicht — die Karte bleibt nutzbar.
        if (!st) return null;
        return (
          <li key={s} class={`media-step ${st.status}`} title={st.detail ?? undefined}>
            <span class="media-step-icon">{STEP_ICON[st.status]}</span> {MEDIA_STEP_LABELS[s]}
            {st.status === "running" && st.progress !== null ? ` ${Math.round(st.progress * 100)} %` : ""}
            {st.detail && (st.status !== "pending" || st.detail.includes("Neustart")) ? <span class="dim"> · {st.detail}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

export function MediaAnalysePage({ sessions }: { sessions: HandOverTarget[] }) {
  const mediaFrame = useMediaFrame();
  const [info, setInfo] = useState<MediaInfo | null>(null);
  const [jobs, setJobs] = useState<MediaJob[]>([]);
  const [url, setUrl] = useState("");
  const [allowCloud, setAllowCloud] = useState(false);
  const [language, setLanguage] = useState("auto");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(() => deviceSession.get(SELECTED));
  const [result, setResult] = useState<MediaResult | null>(null);
  const [resultError, setResultError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void mediaFrame.media.info().then(setInfo).catch((err: unknown) => setError(err instanceof Error ? err.message : "Medien nicht verfügbar"));
  }, []);
  // Poll: steps move while a job runs; the list is small and local.
  useEffect(() => {
    let alive = true;
    const tick = () =>
      mediaFrame.media
        .jobs()
        .then((list) => alive && setJobs(list))
        .catch(() => undefined);
    void tick();
    const timer = setInterval(() => void tick(), 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const current = jobs.find((j) => j.id === selected) ?? null;
  useEffect(() => {
    if (selected) deviceSession.set(SELECTED, selected);
    setResult(null);
    setResultError("");
  }, [selected]);
  // Ein fehlgeschlagener Result-Fetch darf die Zusammenfassung des letzten
  // Steps nicht dauerhaft verschlucken: das 2-s-Poll liefert jedes Mal eine
  // frische current-Identität und retryt, bis das Resultat für den Job steht.
  useEffect(() => {
    if (!current || current.status !== "done") return;
    if (result?.jobId === current.id) return;
    void mediaFrame.media
      .result(current.id)
      .then((r) => {
        setResult(r);
        setResultError("");
      })
      .catch((err: unknown) => setResultError(err instanceof Error ? err.message : "Zusammenfassung nicht verfügbar"));
  }, [current, result]);

  const started = (job: MediaJob) => {
    setJobs((j) => [job, ...j.filter((x) => x.id !== job.id)]);
    setSelected(job.id);
    setUrl("");
  };
  const submitUrl = async (e: Event) => {
    e.preventDefault();
    if (!url.trim()) return;
    setBusy(true);
    setError("");
    try {
      started(await mediaFrame.media.create({ url: url.trim(), allowCloud, language }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Start fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  const pickFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      started(await mediaFrame.media.upload(file, allowCloud, language));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload fehlgeschlagen");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const can = (ok: boolean, text: string) => <span class={`chip ${ok ? "ok" : "subtle"}`}>{ok ? "✓" : "✗"} {text}</span>;
  return (
    <div class="media-page">
      <form class="ui-card media-form" onSubmit={(e) => void submitUrl(e)}>
        <h2>{tMedia("media.analyze_video")}</h2>
        <div class="dim">{tMedia("media.source_help")}</div>
        <div class="row" style="gap: 8px; flex-wrap: wrap">
          <input class="media-url" type="url" inputMode="url" placeholder={tMedia("media.youtube_link")} aria-label={tMedia("media.video_link")} value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} />
          <Button type="submit" disabled={busy || !url.trim() || info?.tools.ytDlp === false} variant="primary">
            {busy ? "…" : "Analysieren"}
          </Button>
        </div>
        <div class="media-upload">
          <span>{tMedia("media.video_file")}</span>
          <input ref={fileInput} type="file" accept="video/*,audio/*" hidden aria-label={tMedia("media.video_file")} onChange={(e) => void pickFile((e.target as HTMLInputElement).files)} />
          <Button disabled={busy} onClick={() => fileInput.current?.click()}>
            {tMedia("media.choose_file")}
          </Button>
        </div>
        <div class="row" style="gap: 12px; flex-wrap: wrap; align-items: center">
          <label>
            <input type="checkbox" checked={allowCloud} disabled={!info?.gemini} onChange={(e) => setAllowCloud((e.target as HTMLInputElement).checked)} /> {tMedia("media.allow_cloud")}
          </label>
          <label>
            {tMedia("media.language")}{" "}
            <select value={language} onChange={(e) => setLanguage((e.target as HTMLSelectElement).value)} aria-label={tMedia("media.language")}>
              <option value="auto">{tMedia("media.automatic")}</option>
              <option value="de">{tMedia("media.german")}</option>
              <option value="en">{tMedia("media.english")}</option>
            </select>
          </label>
        </div>
        {info && (
          <div class="media-caps">
            {can(info.stt, "Transkript lokal")} {can(info.summary, "Zusammenfassung lokal")} {can(info.vision, "Bildbeschreibung lokal")} {can(info.gemini, "Gemini-Schlüssel")} {can(info.tools.ytDlp, "Links (yt-dlp)")}
          </div>
        )}
        {info && !info.gemini && <div class="dim">{tMedia("media.no_gemini")}</div>}
        {error && <div class="reply-error">{error}</div>}
      </form>

      {jobs.length > 0 && (
        <div class="media-jobs">
          {jobs.map((j) => (
            <div key={j.id} class={`card media-job ${j.id === selected ? "selected" : ""}`}>
              <button type="button" class="media-job-head" onClick={() => setSelected(j.id)} aria-expanded={j.id === selected}>
                <strong>{j.title ?? j.source.name ?? j.source.url}</strong>
                <span class={`chip status-${j.status}`}>{STATUS_TEXT[j.status]}</span>
                {j.durationSec ? <span class="dim">{formatTimestamp(j.durationSec * 1000)}</span> : null}
              </button>
              {j.id === selected && (
                <>
                  <StepList job={j} />
                  {j.error && <div class="reply-error">{j.error}</div>}
                  <div class="dim media-egress">
                    {tMedia("media.left_hub")}{" "}
                    {j.egress.length === 0 ? "nichts" : j.egress.map((e) => `${e.service} (${MEDIA_STEP_LABELS[e.step]}${e.own ? ", eigene Hardware" : ""})`).join(" · ")}
                  </div>
                  <div class="row" style="gap: 8px">
                    {(j.status === "running" || j.status === "queued") && (
                      <Button onClick={() => void mediaFrame.media.cancel(j.id).then((x) => setJobs((all) => all.map((y) => (y.id === x.id ? x : y))))}>
                        {t("common.cancel")}
                      </Button>
                    )}
                    {j.status !== "running" && j.status !== "queued" && (
                      <Button
                        onClick={() =>
                          void mediaFrame.media.remove(j.id).then(() => {
                            setJobs((all) => all.filter((y) => y.id !== j.id));
                            setSelected(null);
                          })
                        }
                       class="subtle">
                        {t("common.delete")}
                      </Button>
                    )}
                  </div>
                  {j.status === "done" && result?.jobId !== j.id && resultError && (
                    <div class="reply-error" role="alert">
                      {tMedia("media.summary_unloadable")} {resultError}
                    </div>
                  )}
                  {j.status === "done" && result?.jobId === j.id && <ResultView job={j} result={result} sessions={sessions} />}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
