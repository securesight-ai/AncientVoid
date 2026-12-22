import { useEffect, useState } from "preact/hooks";
import type { PlayerPasteRecord } from "@ancientvoid/contracts";
import { useMediaFrame } from "./frame-context.ts";
import { tMedia } from "../i18n.ts";

/** EPIC-P104: Einfügen einer URL in den Player und der Verlauf der letzten Einfügungen (Historie des Hubs). */
export function usePasteHistory() {
  const { player } = useMediaFrame();
  const [records, setRecords] = useState<PlayerPasteRecord[]>([]);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void player
      .pastes()
      .then((x) => setRecords(Array.isArray(x) ? x : []))
      .catch(() => undefined);
  }, []);
  const submit = async () => {
    if (!url.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await player.paste(url.trim());
      setRecords((r) => [res.record, ...r]);
      if (!res.ok) setError(res.record.detail ?? tMedia("media.not_available"));
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : tMedia("media.not_available"));
    } finally {
      setBusy(false);
    }
  };
  return { records, url, setUrl, busy, error, submit };
}
