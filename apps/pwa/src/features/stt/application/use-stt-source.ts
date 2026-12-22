import { useEffect, useState } from "preact/hooks";
import { useSttFrame } from "./frame-context.ts";
import type { SttModus } from "./mode.ts";

/** Gespeicherter Erkennungsmodus (folgt Änderungen von außen) und lokaler Hub-Status der Spracheingabe. */
export function useSttSource() {
  const { engine, mode } = useSttFrame();
  const [modus, setModus] = useState<SttModus>(() => mode.liesstModus());
  const [status, setStatus] = useState<{ available: boolean; engine?: string }>({ available: false });

  useEffect(() => {
    void engine.sttStatus().then(setStatus);
    const horcht = () => setModus(mode.liesstModus());
    return mode.subscribeSttModus(horcht);
  }, []);

  return { modus, setModus, status };
}
