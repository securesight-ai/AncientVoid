import { useEffect, useState } from "preact/hooks";
import type { PaketCheck } from "@ancientvoid/contracts";
import { useNotificationsFrame } from "./frame-context.ts";

export function usePaketEntscheidung() {
  const { api } = useNotificationsFrame();
  const [stand, setStand] = useState<PaketCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState(false);
  useEffect(() => {
    void api.forHost(null).pakete().then(setStand).catch(() => setFehler(true));
  }, [api]);
  async function entscheiden({ id, seit }: PaketCheck["issues"][number], ja: boolean) {
    setBusy(true);
    setFehler(false);
    try {
      setStand(await api.forHost(null).pakete({ id, seit, ja }));
    } catch {
      setFehler(true);
      await api.forHost(null).pakete().then(setStand).catch(() => setStand(null));
    } finally {
      setBusy(false);
    }
  }
  return { stand, fehler, busy, entscheiden };
}
