import { useEffect, useState } from "preact/hooks";
import type { TerminalTarget } from "@ancientvoid/contracts";
import { useTerminalFrame } from "./frame-context.ts";

interface Args {
  setSelected: (target: string) => void;
  setError: (error: string | null) => void;
  connectRef: { current: (target: string) => Promise<void> };
}

/** Lädt die Ziele der Allowlist; hängt sich an das zuletzt benutzte wieder an, sonst wählt es das erste. */
export function useTerminalTargets({ setSelected, setError, connectRef }: Args): TerminalTarget[] | null {
  const ports = useTerminalFrame();
  const [targets, setTargets] = useState<TerminalTarget[] | null>(null);
  useEffect(() => {
    let alive = true;
    void ports.api.terminals()
      .then((list) => {
        if (!alive) return;
        setTargets(list.terminals);
        const last = ports.last.read();
        const resume = last && list.terminals.some((t) => t.id === last.target) ? last : null;
        if (resume) {
          setSelected(resume.target);
          void connectRef.current(resume.target);
        } else if (list.terminals[0]) setSelected(list.terminals[0].id);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setTargets([]);
        setError(err instanceof Error ? err.message : "Liste nicht ladbar");
      });
    return () => {
      alive = false;
    };
  }, []);
  return targets;
}
