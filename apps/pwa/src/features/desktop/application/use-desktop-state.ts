import { useEffect, useState } from "preact/hooks";
import { useDesktopFrame } from "./frame-context.ts";
import type { CompanionState, DesktopAction, DesktopActionBody } from "./ports.ts";

const POLL_MS = 1000;

/** Zustand der PC-Begleiter und ihrer Aktionen: Abfrage jede Sekunde, Aktion schicken, Aktion abbrechen. */
export function useDesktopState() {
  const { api } = useDesktopFrame();
  const [companions, setCompanions] = useState<CompanionState[] | null>(null);
  const [actions, setActions] = useState<DesktopAction[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const tick = () =>
      api
        .state()
        .then((d) => {
          if (!alive) return;
          setCompanions(d.companions);
          setActions(d.actions);
        })
        .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : "nicht erreichbar"));
    void tick();
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  /** Schickt die Aktion und stellt sie vorn in die Liste; der Aufrufer fängt die Ablehnung. */
  const submit = async (body: DesktopActionBody): Promise<DesktopAction> => {
    const a = await api.action(body);
    setActions((all) => [a, ...all]);
    return a;
  };
  const cancel = (id: string) => void api.cancel(id);

  return { companions, actions, error, setError, submit, cancel };
}
