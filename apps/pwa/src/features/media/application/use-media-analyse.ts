import { useEffect, useState } from "preact/hooks";
import type { MediaJob, MediaResult } from "@ancientvoid/contracts";
import { deviceSession } from "../../../shared/session/device.ts";
import type { MediaInfo } from "./ports.ts";
import { useMediaFrame } from "./frame-context.ts";

const SELECTED = "ancientvoid.mediaJob";

/**
 * EPIC-P10.5 (ADR-0030): Video-Analyse — Fähigkeiten, Aufträge (Poll alle 2 s), Auswahl, Ergebnis des gewählten Auftrags
 * und die Wege Link/Datei starten, abbrechen, löschen. Die Anzeige zeichnet nur.
 */
export function useMediaAnalyse() {
  const { media } = useMediaFrame();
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

  useEffect(() => {
    void media.info().then(setInfo).catch((err: unknown) => setError(err instanceof Error ? err.message : "Medien nicht verfügbar"));
  }, []);
  // Poll: steps move while a job runs; the list is small and local.
  useEffect(() => {
    let alive = true;
    const tick = () =>
      media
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
    void media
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
  const submitUrl = async () => {
    if (!url.trim()) return;
    setBusy(true);
    setError("");
    try {
      started(await media.create({ url: url.trim(), allowCloud, language }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Start fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  /** `onDone` läuft nach dem Hochladen, auch bei Fehler (Dateiauswahl zurücksetzen). */
  const pickFile = async (files: FileList | null, onDone: () => void) => {
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      started(await media.upload(file, allowCloud, language));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload fehlgeschlagen");
    } finally {
      setBusy(false);
      onDone();
    }
  };
  const cancel = (id: string) => void media.cancel(id).then((x) => setJobs((all) => all.map((y) => (y.id === x.id ? x : y))));
  const remove = (id: string) =>
    void media.remove(id).then(() => {
      setJobs((all) => all.filter((y) => y.id !== id));
      setSelected(null);
    });

  return { info, jobs, url, setUrl, allowCloud, setAllowCloud, language, setLanguage, busy, error, selected, setSelected, result, resultError, submitUrl, pickFile, cancel, remove };
}
