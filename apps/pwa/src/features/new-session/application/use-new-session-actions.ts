import { useMemo } from "preact/hooks";
import { useNewSessionFrame } from "./frame-context.ts";
import type { NewSessionClient } from "./ports.ts";

/** Die Hub-Aufrufe des Startformulars für den Ausführungsrechner `host` (null = dieser Hub).
 * Die Präsentation ruft diese Funktionen, den HTTP-Client des Frames fasst sie nicht an (N25).
 * Stabil je Host. */
export function useNewSessionActions(host: string | null): NewSessionClient {
  const { api } = useNewSessionFrame();
  return useMemo<NewSessionClient>(() => {
    const client = api.forHost(host);
    return {
      adapters: () => client.adapters(),
      projects: () => client.projects(),
      createProject: (name) => client.createProject(name),
      adapterModels: (id) => client.adapterModels(id),
      onboardLoop: (id, body) => client.onboardLoop(id, body),
      factoryStart: (body) => client.factoryStart(body),
      createSession: (body) => client.createSession(body),
      workspacePreview: (project) => client.workspacePreview(project),
      customModels: () => client.customModels(),
      addCustomModel: (body) => client.addCustomModel(body),
      removeCustomModel: (id) => client.removeCustomModel(id),
      addPiProvider: (adapterId, body) => client.addPiProvider(adapterId, body),
    };
  }, [api, host]);
}
