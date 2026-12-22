import { useEffect, useState } from "preact/hooks";
import type { SteerInput } from "@ancientvoid/contracts";
import type { FactoryCommandBody, LoopSessionApi, LoopsClient } from "./ports.ts";

const DRIVER_POLL_MS = 5000;

/** Treiber-Status wird gelesen, nicht geraten: endet nur der Treiber, darf der Beobachter nicht „läuft“ zeigen. */
export function useDriverStatus(api: Pick<LoopSessionApi, "session">, driverId: string | null): string | null {
  const [driverStatus, setDriverStatus] = useState<string | null>(null);
  useEffect(() => {
    if (!driverId) return;
    let live = true;
    const read = () => api.session(driverId).then((r) => live && setDriverStatus(r.status)).catch(() => live && setDriverStatus(null));
    void read();
    const timer = setInterval(() => void read(), DRIVER_POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [api, driverId]);
  return driverStatus;
}

/** Befehle an den Loop (Parken, Fortsetzen, Betriebsart): die Antwort des Connectors und jeder Fehler gehen als Text an `onError`. */
export function useLoopSteer(api: Pick<LoopSessionApi, "steer">, sessionId: string, onError: (message: string) => void) {
  return async (input: SteerInput): Promise<void> => {
    try {
      const ack = await api.steer(sessionId, input);
      if (!ack.ok) onError(ack.detail ?? "Der Loop hat den Befehl abgelehnt.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Befehl fehlgeschlagen.");
    }
  };
}

/** Factory-Befehle (Wiederaufnehmen, Lauf beenden, Betriebsart) mit `busy`; eine Ablehnung geht als Text an `onError`. */
export function useFactoryCommand(client: Pick<LoopsClient, "factoryCommand">, sessionId: string, onError: (message: string) => void) {
  const [busy, setBusy] = useState(false);
  const run = async (body: FactoryCommandBody): Promise<void> => {
    setBusy(true);
    const ack = await client.factoryCommand(sessionId, body);
    setBusy(false);
    if (!ack.ok) onError(ack.detail ?? "Der Befehl wurde abgelehnt.");
  };
  return { busy, run };
}
