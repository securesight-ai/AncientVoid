import { useEffect, useState } from "preact/hooks";
import type { VerdichtungsMitte } from "@ancientvoid/contracts";
import type { ChatCompactionPort } from "./ports.ts";

/**
 * Die gemessenen Verdichtungsläufe des Hub — einmal geholt, dann still.
 *
 * Die Mitte je Adapter und Modell ändert sich selten genug, dass ein Holen beim Öffnen reicht;
 * während eine Zusammenfassung läuft, nachzufragen würde die Anzeige verwirren statt informieren.
 */
export function useChatCompactions(port: ChatCompactionPort) {
  const [grundlagen, setGrundlagen] = useState<VerdichtungsMitte[]>([]);
  useEffect(() => {
    let gehalten = true;
    port
      .compactions()
      .then((werte) => {
        if (gehalten) setGrundlagen(werte);
      })
      .catch(() => undefined);
    return () => {
      gehalten = false;
    };
  }, [port]);
  return { grundlagen };
}
