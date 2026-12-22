import { useRef, useState } from "preact/hooks";
import type { LoopSpec } from "@ancientvoid/contracts";
import { useNewSessionFrame } from "./frame-context.ts";
import { startSession, type StartRequest, type StartResult } from "./submit.ts";

/** Startet die Session: ein Lauf zugleich, `busy` und `error` für die Maske, Einrichtungshinweis (`onboardNote`).
 * `onStarted` bekommt das Ergebnis, `onboarded` die frisch eingerichtete Linie. */
export function useSessionSubmit() {
  const frame = useNewSessionFrame();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [onboardNote, setOnboardNote] = useState("");
  const submitting = useRef(false);

  const submit = async (request: StartRequest, on: { onboarded: (loop: LoopSpec) => void; onStarted: (started: StartResult) => void }) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const started = await startSession(frame, request, { setOnboardNote, onboarded: on.onboarded });
      if (!started) return;
      on.onStarted(started);
    } catch (err) {
      setOnboardNote("");
      setError(err instanceof Error ? err.message : "create failed");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return { busy, error, setError, onboardNote, submit };
}
