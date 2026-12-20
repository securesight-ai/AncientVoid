import { languageEntry, t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { SttFaehigkeiten, SttModus } from "../application/ports.ts";
import { SettingRow, SettingsSection } from "./parts.tsx";
import type { TtsSettingsView } from "@ancientvoid/contracts";
import type { TtsStatus } from "../application/ports.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "../application/frame-context.ts";


/**
 * ADR-0095 (Nachtrag): die Quelle der Spracheingabe — lokal am Hub oder über den
 * Browser (meist Cloud) — wird pro Gerät gespeichert. Der schnelle Weg ist
 * „Mikro-Knopf gedrückt halten"; dieser Abschnitt ist der nachschlagbare, damit die
 * Wahl auch ohne dieses Wissen zu finden ist.
 */
const OPTIONEN: { wert: SttModus; knopf: string; label: string }[] = [
  { wert: "auto", knopf: "stt-modus-s-auto", label: "Automatisch" },
  { wert: "lokal", knopf: "stt-modus-s-lokal", label: "Lokal" },
  { wert: "browser", knopf: "stt-modus-s-browser", label: "Browser" },
];

export function VoiceSettings() {
  const settingsFrame = useSettingsFrame();
  const [modus, setModus] = useState<SttModus>(() => settingsFrame.stt.liesstModus());
  const [status, setStatus] = useState<{ available: boolean; engine?: string }>({ available: false });

  useEffect(() => {
    void settingsFrame.stt.sttStatus().then(setStatus);
    const horcht = () => setModus(settingsFrame.stt.liesstModus());
    return settingsFrame.stt.subscribeSttModus(horcht);
  }, []);

  const faehigkeiten: SttFaehigkeiten = {
    lokalVerfuegbar: status.available,
    aufnahmeMoeglich: settingsFrame.stt.recordingSupported(),
    browserFaehig: settingsFrame.stt.speechRecognitionSupported(),
  };
  const pfad = settingsFrame.stt.waehlePfad(modus, faehigkeiten);

  return (
    <>
      <SettingsSection title={tSettings("settings.voice_input")} testid="settings-voice">
        <SettingRow label={t("composer.source")} hint="auch: Mikro-Knopf halten">
          <span class="segmented" role="group" aria-label={tSettings("settings.voice_source")}>
            {OPTIONEN.map((o) => (
              <button
                key={o.wert}
                type="button"
                data-testid={o.knopf}
                class={o.wert === modus ? "active" : ""}
                aria-pressed={o.wert === modus}
                onClick={() => setModus(settingsFrame.stt.setzeModus(o.wert))}
              >
                {o.label}
              </button>
            ))}
          </span>
        </SettingRow>
        <div class="stt-modus-note" data-testid="stt-modus-s-note">
          {pfad === "kein" ? settingsFrame.stt.grund(modus, faehigkeiten) : settingsFrame.stt.modusHinweis(modus, faehigkeiten, status.engine)}
        </div>
      </SettingsSection>
      <TtsSettingsSection />
    </>
  );
}

/**
 * EPIC-P75 (ADR-0097 §2): Sprachausgabe im SettingsStore — URL/Engine/Sprache/
 * Tempo/Timeout, runtime änderbar ohne Hub-Restart. Die Hörprobe ist Verifikation
 * und Autoplay-Geste in einem; die Verfügbarkeit kommt aus der echten Hub-Probe.
 */
function TtsSettingsSection() {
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

  const verfuegbarkeit = status === null
    ? "…"
    : status.available
      ? `${tSettings("tts.status_ok")}${status.engine ? ` · ${status.engine}` : ""}`
      : `${t(status.checkedMsAgo === undefined ? "tts.reason_unconfigured" : "tts.reason_unreachable")}${status.checkedMsAgo === undefined ? "" : ` · ${tSettings(settingsFrame.tts.checkedAgo(status.checkedMsAgo).key, { n: settingsFrame.tts.checkedAgo(status.checkedMsAgo).n })}`}`;

  return (
    <SettingsSection title={tSettings("settings.tts")} testid="settings-tts">
      <div class="dim settings-intro">{tSettings("tts.hint")}</div>
      <label>
        {tSettings("tts.url")}
        <input value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} placeholder={tSettings("tts.url_ph")} autocapitalize="off" autocorrect="off" spellcheck={false} data-testid="tts-url-input" />
      </label>
      <label>
        {tSettings("tts.engine")}
        <input value={engine} onInput={(e) => setEngine((e.target as HTMLInputElement).value)} placeholder={tSettings("tts.engine_ph")} autocapitalize="off" autocorrect="off" spellcheck={false} />
      </label>
      <SettingRow label={tSettings("tts.language")}>
        <span class="segmented" role="group" aria-label={tSettings("tts.language")}>
          {(["de", "en"] as const).map((code) => (
            <button key={code} type="button" data-testid={`tts-lang-${code}`} class={code === language ? "active" : ""} aria-pressed={code === language} onClick={() => setLanguage(code)}>
              {languageEntry(code).label}
            </button>
          ))}
        </span>
      </SettingRow>
      <label>
        {tSettings("tts.speed")}
        <input type="number" min="0.5" max="2" step="0.05" value={speed} onInput={(e) => setSpeed((e.target as HTMLInputElement).value)} data-testid="tts-speed-input" />
      </label>
      <label>
        {tSettings("tts.timeout")}
        <input type="number" min="1000" max="600000" step="500" value={timeoutMs} onInput={(e) => setTimeoutMs((e.target as HTMLInputElement).value)} />
      </label>
      <div class="dim" data-testid="tts-availability">{verfuegbarkeit}</div>
      <div class="row" style="gap: 8px">
        <Button disabled={busy || !dirty} onClick={() => void save()} variant="primary" class={busy ? "busy" : undefined} data-testid="tts-save">
          {t("common.save")}
        </Button>
        <Button disabled={probiert} onClick={() => void hoerprobe()} class={probiert ? "busy" : undefined} data-testid="tts-probe">
          {tSettings("tts.probe")}
        </Button>
      </div>
      {message && <div class={message.ok ? "fleet-message ok" : "fleet-message reply-error"} data-testid="tts-message">{message.text}</div>}
    </SettingsSection>
  );
}
