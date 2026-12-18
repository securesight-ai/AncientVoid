import type { Http } from "../../../shared/session/http.ts";
import type {
  CommandPlan,
  CommandsClient,
  CommandsProject,
  CommandsSession,
  StepResult,
} from "../application/ports.ts";

/** Feature-eigene Commands-HTTP (aus shared/api.ts herausgelöst, T112.84). */
export function createCommandsHttpClient({ api }: Http): CommandsClient {
  return {
    fleetSessions: async () => (await api<{ sessions: CommandsSession[] }>("/api/fleet")).sessions,
    sessions: () => api<CommandsSession[]>("/api/sessions"),
    projects: () => api<{ projects: CommandsProject[] }>("/api/projects"),
    commandPlan: (text, context, answers) =>
      api<CommandPlan>("/api/commands/plan", {
        method: "POST",
        body: JSON.stringify({ text, context, ...(answers ? { answers } : {}) }),
      }),
    commandExecute: (id, context) =>
      api<{ planId: string; results: StepResult[]; repeated: boolean }>(`/api/commands/${id}/execute`, {
        method: "POST",
        body: JSON.stringify({ context }),
      }),
    commandTransform: (text, transform) =>
      api<{ text: string; model: string; provider: string; latencyMs: number }>("/api/commands/transform", {
        method: "POST",
        body: JSON.stringify({ text, transform }),
      }),
  };
}
