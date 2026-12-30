/**
 * Eigene Spracherkennung des Hubs (ADR-0195): Der Hub lädt sie auf Wunsch selbst, startet sie bei Bedarf und hält sie am Laufen.
 */
export type SttEngineState =
  /** Nicht installiert, auf diesem Rechner aber möglich. */
  | "missing"
  /** Lädt oder richtet ein; ein Abbruch setzt an derselben Stelle wieder an. */
  | "installing"
  | "ready"
  /** Installation oder Start sind gescheitert, `problem` sagt woran. */
  | "failed"
  /** Dieser Rechner kann es nicht (System oder Arbeitsspeicher). */
  | "unsupported";

export type SttEngineProblem = "network" | "disk" | "memory" | "platform" | "checksum" | "start" | "other";

export interface SttEngineStatus {
  state: SttEngineState;
  /** Name der Erkennung, wie die Oberfläche ihn zeigt. */
  engine: string;
  /** Kleine Fassung für Rechner mit wenig Arbeitsspeicher. */
  small: boolean;
  /** Größe des Downloads und wie viel davon da ist. */
  totalBytes: number;
  doneBytes: number;
  problem: SttEngineProblem | null;
  /** Was sonst gerade zuhört, falls der Betreiber eine andere Erkennung eingetragen hat. */
  other: string | null;
}
