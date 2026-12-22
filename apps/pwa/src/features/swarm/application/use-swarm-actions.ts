import { useMemo } from "preact/hooks";
import { useSwarmFrame } from "./frame-context.ts";
import type { SwarmClient } from "./ports.ts";

/** Die Hub-Aufrufe der Swarms für den Ausführungsrechner `host` (null = dieser Hub). Die
 * Präsentation ruft diese Funktionen, den HTTP-Client des Frames fasst sie nicht an (N25).
 * Stabil je Host. */
export function useSwarmActions(host: string | null): SwarmClient {
  const { api } = useSwarmFrame();
  return useMemo<SwarmClient>(() => {
    const client = api.forHost(host);
    return {
      swarmsScope: client.swarmsScope,
      swarmList: () => client.swarmList(),
      swarmStart: (input) => client.swarmStart(input),
      swarmAnswer: (id, gateId, label) => client.swarmAnswer(id, gateId, label),
      swarmCancel: (id, reason) => client.swarmCancel(id, reason),
      swarmArchive: (id, archived) => client.swarmArchive(id, archived),
      swarmDelete: (id) => client.swarmDelete(id),
      adapters: () => client.adapters(),
      projects: () => client.projects(),
    };
  }, [api, host]);
}
