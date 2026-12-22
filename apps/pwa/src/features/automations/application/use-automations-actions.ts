import { useMemo } from "preact/hooks";
import { useAutomationsFrame, useClient } from "./frame-context.ts";
import type { AutomationsClient } from "./ports.ts";

/** Der Client des gewählten Ausführungsrechners (null = dieser Hub); die Pane stellt ihn dem Baum bereit. */
export function useHostClient(host: string | null): AutomationsClient {
  const { api } = useAutomationsFrame();
  return useMemo(() => api.forHost(host), [api, host]);
}

/** Die Hub-Aufrufe der Automationen für die Präsentation: sie ruft diese Funktionen, den
 * HTTP-Client des Frames fasst sie nicht an (N25). Stabil je Client (je Ausführungsrechner). */
export function useAutomationsActions(): AutomationsClient {
  const client = useClient();
  return useMemo<AutomationsClient>(
    () => ({
      automationsScope: client.automationsScope,
      automations: () => client.automations(),
      automationActions: (project) => client.automationActions(project),
      automationCreate: (definition, promptText) => client.automationCreate(definition, promptText),
      automationUpdate: (id, definition, promptText) => client.automationUpdate(id, definition, promptText),
      automationHistory: (id) => client.automationHistory(id),
      automationResolve: (id, claimKey, note) => client.automationResolve(id, claimKey, note),
      automationRunNow: (id, generation) => client.automationRunNow(id, generation),
      automationSetEnabled: (id, enabled, generation) => client.automationSetEnabled(id, enabled, generation),
      automationTemplate: (id) => client.automationTemplate(id),
      externalJobs: () => client.externalJobs(),
      fleetHello: () => client.fleetHello(),
      createSession: (body) => client.createSession(body),
      adapters: () => client.adapters(),
      projects: () => client.projects(),
      swarmList: () => client.swarmList(),
    }),
    [client],
  );
}
