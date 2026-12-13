import type { EvaluationClient, EvaluationShell } from "./ports.ts";

let client: EvaluationClient | null = null;
let shell: EvaluationShell | null = null;

export function wireEvaluation(next: { api: EvaluationClient; shell: EvaluationShell }): void {
  if (client) throw new Error("evaluation already wired");
  client = next.api;
  shell = next.shell;
}

export function resetEvaluation(): void {
  client = null;
  shell = null;
}

export function evaluationApi(): EvaluationClient {
  if (!client) throw new Error("evaluation: API nicht verdrahtet");
  return client;
}

export function evaluationSessionHash(sessionId: string, hostId?: string | null, seq?: number | null): string {
  if (!shell) throw new Error("evaluation: Shell nicht verdrahtet");
  return shell.sessionHash(sessionId, hostId, seq);
}
