import { useState } from "preact/hooks";
import { useSessionFrame } from "./frame-context.ts";

/** Wie lange das Ergebnis des Kopierens sichtbar bleibt. */
const SHOW_MS = 1500;

/**
 * Text in die Ablage kopieren (ADR-0090) und zeigen, ob es wirklich geklappt hat: `ok` oder `fail` für
 * 1,5 s, danach wieder leer. `origin` ordnet den Eintrag der Ablage zu.
 */
export function useShelfCopy(origin: "eintrag" | "befehl") {
  const frame = useSessionFrame();
  const [state, setState] = useState<"" | "ok" | "fail">("");
  const copy = async (text: string): Promise<void> => {
    const ok = await frame.shell.copyIntoShelf(text, origin);
    setState(ok ? "ok" : "fail");
    setTimeout(() => setState(""), SHOW_MS);
  };
  return { state, copy };
}
