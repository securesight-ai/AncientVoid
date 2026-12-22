import { useEffect, useState } from "preact/hooks";
import type { SttModus } from "./ports.ts";
import { useSettingsFrame } from "./frame-context.ts";

/** Spracheingabe-Quelle: gespeicherter Modus (folgt Änderungen von außen) und lokaler Hub-Status. */
export function useVoiceSource() {
  const stt = useSettingsFrame().stt;
  const [modus, setModus] = useState<SttModus>(() => stt.liesstModus());
  const [status, setStatus] = useState<{ available: boolean; engine?: string }>({ available: false });

  useEffect(() => {
    void stt.sttStatus().then(setStatus);
    const horcht = () => setModus(stt.liesstModus());
    return stt.subscribeSttModus(horcht);
  }, []);

  return { modus, setModus, status };
}
