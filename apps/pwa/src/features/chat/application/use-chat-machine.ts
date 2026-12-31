import { useCallback, useEffect, useState } from "preact/hooks";
import type { ChatEngine, ChatEnginesView } from "@ancientvoid/contracts";
import type { ChatMachinePort } from "./ports.ts";

const REFRESH_MS = 4000;

export interface ChatMachine {
  /** Der Stand der lokalen Modelle; `null` = noch nichts gelesen oder ein Hub ohne diese Auskunft. */
  view: ChatEnginesView | null;
  /** Gewählt, aber noch nicht gestartet. */
  chosen: string | null;
  choose(id: string | null): void;
  sending: boolean;
  /** Warum der Start nicht ging; `null` = kein Fehler, leer = ohne Angabe. */
  failure: string | null;
  start(engine: ChatEngine): void;
}

/** Stand und Wechsel der lokalen Modelle, solange der Dialog offen ist — jede Abfrage kostet den Hub einen Prozess (ADR-0199). */
export function useChatMachine(port: ChatMachinePort, adapterId: string | null, onModel: (model: string) => void): ChatMachine {
  const [view, setView] = useState<ChatEnginesView | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    const next = await port.load();
    // Eine einzelne misslungene Abfrage (Funkloch) lässt die Auswahl stehen.
    if (next !== null) setView(next);
  }, [port]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const run = async (engine: ChatEngine): Promise<void> => {
    setSending(true);
    const ack = await port.start(engine.id);
    // Manche Assistenten folgen dem laufenden Modell von selbst; den anderen sagt es der Chat gleich mit.
    const model = adapterId === null ? undefined : engine.models[adapterId];
    if (ack.ok && model !== undefined) onModel(model);
    await load();
    setSending(false);
    setFailure(ack.ok ? null : (ack.detail ?? ""));
    if (ack.ok) setChosen(null);
  };

  return {
    view,
    chosen,
    choose: (id) => { setFailure(null); setChosen(id); },
    sending,
    failure,
    start: (engine) => void run(engine),
  };
}
