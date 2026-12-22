import { useMemo } from "preact/hooks";
import { useNewSessionFrame } from "./frame-context.ts";
import type { NewSessionClient } from "./ports.ts";

/** Der Hub-Client des Startformulars für den Ausführungsrechner `host` (null = dieser Hub).
 * Stabil je Host; die Aufrufe selbst machen die Hooks der application/ (N25). */
export function useNewSessionActions(host: string | null): NewSessionClient {
  const { api } = useNewSessionFrame();
  return useMemo(() => api.forHost(host), [api, host]);
}
