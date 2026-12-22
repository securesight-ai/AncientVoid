import type { PrecheckResult } from "./scheduler.ts";
import type { AutomationPrechecker } from "./service.ts";
import type { AutomationsIo } from "./ports.ts";
import { resolveAutomationAction } from "./action-catalog.ts";
import { isProjectPathAllowed } from "./project-policy.ts";
import { actionArgv, SwarmStart, AUTOMATION_LIMITS, type ActionDefinition } from "@ancientvoid/contracts";

/** Prechecker der Hub-Instanz: Projekt-Policy, Obergrenze `AUTOMATION_LIMITS.prechecks`, Spawn hinter dem Port. */
export function createHubPrechecker(deps: { projectRoots: string[]; actions?: ActionDefinition[]; io: AutomationsIo }, signal: AbortController): AutomationPrechecker {
  const { io } = deps;
  let activePrechecks = 0;
  return {
    stop() { signal.abort(); },
    async run(actionId, definition, deadlineMs, templateText): Promise<PrecheckResult> {
      const project = definition.target.kind === "swarm"
        ? templateText ? SwarmStart.parse(JSON.parse(templateText)).project : null
        : definition.target.project;
      if (!project) return "precheck";
      if (deps.projectRoots.length > 0 && !(await isProjectPathAllowed(project, deps.projectRoots, io))) return "auth";
      const action = await resolveAutomationAction(deps.actions, project, actionId, io);
      if (!action) return "precheck";
      if (activePrechecks >= AUTOMATION_LIMITS.prechecks) return "quota";
      activePrechecks++;
      let code: number | "timeout" | "spawn_error";
      try { code = await io.runArgv(actionArgv(action, {}), project, Math.min(deadlineMs, action.timeoutMs), signal.signal); }
      finally { activePrechecks--; }
      if (code === "timeout") return "precheck_timeout";
      if (code === "spawn_error") return "precheck";
      return code === 0 ? "ok" : "precheck_exit";
    },
  };
}
