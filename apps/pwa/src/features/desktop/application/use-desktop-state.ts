import { useEffect, useRef, useState } from "preact/hooks";
import { useDesktopFrame } from "./frame-context.ts";
import type { CompanionState, DesktopAction, DesktopActionBody } from "./ports.ts";

const POLL_MS = 1000;

const ENDED = ["done", "failed", "refused", "cancelled", "expired", "uncertain"];

/** Zustand der PC-Begleiter und ihrer Aktionen: Abfrage jede Sekunde, Aktion schicken, Aktion abbrechen.
 * `onTyped(text)` meldet, dass der PC den gesendeten Text wirklich getippt hat (BUG-0047: erst dann wird
 * die Eingabe geleert; bei Ablehnung, Fehler oder Ablauf bleibt der Text stehen). */
export function useDesktopState(onTyped: (text: string) => void = () => undefined) {
  const { api } = useDesktopFrame();
  const [companions, setCompanions] = useState<CompanionState[] | null>(null);
  const [actions, setActions] = useState<DesktopAction[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sent = useRef<{ id: string; text: string } | null>(null);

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

  /** Schickt die Aktion und stellt sie vorn in die Liste. */
  const submit = async (body: DesktopActionBody): Promise<DesktopAction> => {
    const a = await api.action(body);
    setActions((all) => [a, ...all]);
    return a;
  };
  const cancel = (id: string) => void api.cancel(id);

  useEffect(() => {
    const s = sent.current;
    const a = s ? actions.find((x) => x.id === s.id) : undefined;
    if (!s || !a) return;
    if (a.status === "done") onTyped(s.text);
    if (ENDED.includes(a.status)) sent.current = null;
  }, [actions]);

  /** Schickt eine Eingabe an den PC und merkt sich den Text, bis der PC ihn getippt hat; `error` trägt die Ablehnung. */
  const send = async (body: DesktopActionBody, text: string) => {
    setBusy(true);
    setError("");
    try {
      const a = await submit(body);
      if (body.kind !== "key") sent.current = { id: a.id, text };
    } catch (err) {
      setError(err instanceof Error ? err.message : "abgelehnt");
    } finally {
      setBusy(false);
    }
  };

  return { companions, actions, error, busy, send, cancel };
}
