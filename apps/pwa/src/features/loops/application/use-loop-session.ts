import { useEffect, useState } from "preact/hooks";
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

/** Ein Befehl an den Loop; die Antwort des Connectors (`ok`/`detail`) kommt unverändert zurück. */
export const steerLoop = (api: Pick<LoopSessionApi, "steer">, sessionId: string, input: Parameters<LoopSessionApi["steer"]>[1]) =>
  api.steer(sessionId, input);

/** Ein Factory-Befehl (Wiederaufnehmen, Lauf beenden, Betriebsart). */
export const sendFactoryCommand = (client: Pick<LoopsClient, "factoryCommand">, sessionId: string, body: FactoryCommandBody) =>
  client.factoryCommand(sessionId, body);
