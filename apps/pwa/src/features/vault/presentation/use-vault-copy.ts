import { useEffect, useRef, useState } from "preact/hooks";
import { useVaultFrame } from "../application/frame-context.ts";
import { tv } from "../i18n.ts";

/** Wie lange die Kopier-Taste ihre Rückmeldung zeigt (wie die Chat-Kopiertaste). */
const COPY_FEEDBACK_MS = 1500;

type CopyState = "" | "ok" | "fail" | "large" | "binary";

/** Nutzerwunsch 29.11.2026: den Inhalt einer Datei kopieren — auf dem Handy gibt es kein
 * „alles markieren“ über den Dateiinhalt. Im Editor ist der Text im Fenster der Stand (auch
 * was noch nicht gespeichert ist); in der Ansicht liest der Hub die Datei. Binärdateien und
 * alles über 1 MiB (`VaultRead.text === null`) sagen das ehrlich, statt Müll zu kopieren. */
export function useVaultCopy(editMode: boolean, textRef: { current: string }, onError: (message: string) => void) {
  const vaultFrame = useVaultFrame();
  const [state, setState] = useState<CopyState>("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const flash = (next: CopyState) => {
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState(""), COPY_FEEDBACK_MS);
  };
  const copy = async (path: string) => {
    let body: string;
    if (editMode) body = textRef.current;
    else {
      try {
        const api = vaultFrame.api;
        const meta = await api.fileMeta(path);
        if (meta.family !== "text") return flash("binary");
        const read = await api.read(path);
        if (read.text === null) return flash("large");
        body = read.text;
      } catch (err) {
        onError(err instanceof Error ? err.message : "Datei nicht lesbar.");
        return;
      }
    }
    flash((await vaultFrame.copyText(body)) ? "ok" : "fail");
  };
  const label =
    state === "ok" ? tv("vault.copied")
    : state === "fail" ? tv("vault.not_allowed")
    : state === "large" ? tv("vault.copy_too_large")
    : state === "binary" ? tv("vault.copy_binary")
    : tv("vault.copy");
  return { label, copy };
}
