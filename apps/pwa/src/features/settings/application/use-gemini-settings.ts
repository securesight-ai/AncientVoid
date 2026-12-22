import { useEffect, useState } from "preact/hooks";
import { useSettingsFrame } from "./frame-context.ts";

/** T7.10: Gemini-Schlüssel, schreibend — der Hub sagt nur, ob einer gesetzt ist. */
export function useGeminiSettings() {
  const settingsFrame = useSettingsFrame();
  const [state, setState] = useState<{ configured: boolean; model: string } | null>(null);
  const [key, setKey] = useState("");
  const [model, setModel] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    settingsFrame.api
      .settings()
      .then((s) => {
        setState(s.gemini);
        setModel(s.gemini.model);
      })
      .catch(() => setState(null));
  }, []);

  const save = async (body: { apiKey?: string | null; model?: string }) => {
    setBusy(true);
    setMessage(null);
    try {
      const s = await settingsFrame.api.setGemini(body);
      setState(s.gemini);
      setKey("");
      setMessage({ ok: true, text: body.apiKey === null ? "Schlüssel entfernt." : "Gespeichert." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Speichern fehlgeschlagen" });
    } finally {
      setBusy(false);
    }
  };

  return { state, key, setKey, model, setModel, message, busy, save };
}
