import { useEffect, useState } from "preact/hooks";
import type { TtsSettingsView } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "./frame-context.ts";
import type { TtsStatus } from "./ports.ts";

/** EPIC-P75 (ADR-0097 §2): Sprachausgabe im SettingsStore laden, speichern, probehören. */
export function useTtsSettings() {
  const settingsFrame = useSettingsFrame();
  const [saved, setSaved] = useState<TtsSettingsView | null>(null);
  const [url, setUrl] = useState("");
  const [engine, setEngine] = useState("");
  const [language, setLanguage] = useState<"de" | "en">("de");
  const [speed, setSpeed] = useState("1");
  const [timeoutMs, setTimeoutMs] = useState(String(120_000));
  const [status, setStatus] = useState<TtsStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [probiert, setProbiert] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void settingsFrame.api
      .ttsSettings()
      .then((s) => {
        setSaved(s.tts);
        setUrl(s.tts.url ?? "");
        setEngine(s.tts.engine ?? "");
        setLanguage(s.tts.language);
        setSpeed(String(s.tts.speed));
        setTimeoutMs(String(s.tts.timeoutMs));
      })
      .catch(() => setSaved(null));
    void settingsFrame.tts.refreshTtsStatus().then(setStatus);
  }, []);

  const dirty =
    (url.trim() || null) !== (saved?.url ?? null) ||
    (engine.trim() || null) !== (saved?.engine ?? null) ||
    language !== saved?.language ||
    Number(speed) !== saved?.speed ||
    Number(timeoutMs) !== saved?.timeoutMs;

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await settingsFrame.api.setTtsSettings({
        url: url.trim() || null,
        engine: engine.trim() || null,
        language,
        speed: Number(speed),
        timeoutMs: Number(timeoutMs),
      });
      setSaved(res.tts);
      setUrl(res.tts.url ?? "");
      setEngine(res.tts.engine ?? "");
      setLanguage(res.tts.language);
      setSpeed(String(res.tts.speed));
      setTimeoutMs(String(res.tts.timeoutMs));
      setMessage({ ok: true, text: tSettings("tts.saved") });
      setStatus(await settingsFrame.tts.refreshTtsStatus());
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : tSettings("tts.save_failed") });
    } finally {
      setBusy(false);
    }
  };

  const hoerprobe = async () => {
    setProbiert(true);
    setMessage(null);
    try {
      const handle = await settingsFrame.tts.ttsPlayer.speak(tSettings("tts.probe_text"));
      await handle.ended;
      setMessage({ ok: true, text: tSettings("tts.probe_done") });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : t("tts.error") });
      setStatus(await settingsFrame.tts.refreshTtsStatus());
    } finally {
      setProbiert(false);
    }
  };

  return { saved, url, setUrl, engine, setEngine, language, setLanguage, speed, setSpeed, timeoutMs, setTimeoutMs, status, busy, probiert, message, dirty, save, hoerprobe };
}
