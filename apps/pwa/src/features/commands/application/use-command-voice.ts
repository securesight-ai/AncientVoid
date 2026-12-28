import { useEffect, useRef, useState } from "preact/hooks";
import { useCommandsFrame } from "./frame-context.ts";

/** EPIC-P128 T128.14: Befehl sprechen. `on` hört zu, `working` erkennt noch; der Text geht an `onText`. */
export function useCommandVoice(onPartial: (text: string) => void, onText: (text: string) => void) {
  const { shell } = useCommandsFrame();
  const [state, setState] = useState<"off" | "on" | "working">("off");
  const [error, setError] = useState("");
  const running = useRef<{ stop(): void; cancel(): void } | null>(null);
  const live = useRef({ onPartial, onText });
  live.current = { onPartial, onText };

  const over = (message = "") => {
    running.current = null;
    setState("off");
    setError(message);
  };
  const cancel = () => {
    running.current?.cancel();
    over();
  };
  /** Startet; läuft es schon, ist der Satz damit zu Ende. */
  const toggle = () => {
    if (running.current) return running.current.stop();
    setError("");
    setState("on");
    running.current = shell.listen({
      onPartial: (text) => live.current.onPartial(text),
      onHeard: () => setState("working"),
      onText: (text) => {
        over();
        live.current.onText(text);
      },
      onError: over,
    });
  };
  useEffect(() => () => running.current?.cancel(), []);
  return { state, error, toggle, cancel, active: () => running.current !== null };
}
