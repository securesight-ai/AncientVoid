/** T96.14 S5b/S6: Dispatch-Hafen und Lauf-Messung der Fabric über die Dark Factory. */
import { LOOP_ARG, loopAdapterId, type LoopStartSpec } from "@ancientvoid/contracts";
import type { DarkFactory } from "../features/dark-factory/index.ts";
import type { FabricDispatcher, FabricRunProbe } from "../features/fabric/application/dispatch.ts";
import { fabricTarget } from "../features/fabric/domain/contract-text.ts";

/** Was der Dispatch von den Sessions braucht (Strukturspiegel von `SessionManager.create`). */
interface FabricSessions {
  create(
    spec: { adapter: string; project: string; prompt?: string; title?: string; args?: Record<string, unknown> },
    actor: string,
    opts?: { allowSecrets?: boolean },
  ): Promise<{ id: string; status: string }>;
  stop?(sessionId: string, actor?: string): Promise<unknown>;
}

/**
 * T96.14 S5b: der Dispatch-Hafen der Fabric ist der Dark-Lauf. Gleicher Weg wie `launchDark` der Automationen:
 * Allowlist, Vorab-Prüfung der Bremsen, dann `ralph-hub` in `dark` auf dem Ziel `FAB-…` — dessen Startvertrag
 * liefert der Hub über `LoopDarkGate.contract`, nie ein Text aus den Optionen. Die Agenten-CLI ist Betreiber-Einstellung
 * (`darkFactory.agentCommand`), nicht Teil eines API-Auftrags.
 */
export function wireFabricDispatcher(input: {
  darkFactory: Pick<DarkFactory, "settings" | "allowsProject" | "busy" | "preflight" | "refusalFor">;
  sessions: FabricSessions;
}): FabricDispatcher {
  const { darkFactory, sessions } = input;
  return {
    busy: (repo) => darkFactory.busy(repo),
    async stop(sessionId) {
      await sessions.stop?.(sessionId, "fabric:cancel");
    },
    async start(req) {
      const settings = darkFactory.settings();
      if (!settings.ok || !settings.config.enabled) return { ok: false, retry: true, code: "fabric_off", reason: "Dark Factory ist aus" };
      if (!darkFactory.allowsProject(req.repo)) return { ok: false, retry: false, code: "project_not_allowed", reason: "Projekt steht nicht in darkFactory.projects" };
      const command = settings.config.agentCommand?.trim();
      if (!command) return { ok: false, retry: false, code: "no_agent_command", reason: "darkFactory.agentCommand ist nicht gesetzt" };
      const target = fabricTarget(req.projectId, req.task.id);
      const preflight = darkFactory.preflight(req.repo, target);
      if (!preflight.ok) {
        // `limit`/`duplicate`/`off` heilen von selbst (Tag, laufender Lauf, Schalter) — nur `state` ist ein Fehler.
        return { ok: false, retry: preflight.code !== "state", code: `dark_${preflight.code}`, reason: preflight.reason };
      }
      const start: LoopStartSpec = {
        project: req.repo,
        goal: req.task.objective,
        mode: "dark",
        options: { target, command, defined: "true" },
      };
      try {
        const record = await sessions.create(
          { adapter: loopAdapterId("ralph-hub"), project: req.repo, prompt: req.task.objective, title: target, args: { [LOOP_ARG]: start } },
          `fabric:${req.claimKey}`.slice(0, 120),
          { allowSecrets: true },
        );
        if (record.status !== "error") return { ok: true, sessionId: record.id };
        const refusal = darkFactory.refusalFor(record.id);
        return { ok: false, retry: refusal ? refusal.code !== "state" : false, code: refusal ? `dark_${refusal.code}` : "start_failed", reason: refusal?.reason ?? `Dark-Start gescheitert (Session ${record.id})` };
      } catch (err) {
        return { ok: false, retry: true, code: "start_threw", reason: err instanceof Error ? err.message.slice(0, 200) : "Fehler beim Start" };
      }
    },
  };
}

/**
 * T96.14 S6: Ergebnis und Kosten eines Dark-Laufs. Kosten und Tokens nur, wo die Session sie meldet
 * (`metrics.cost/tokens` ≠ unknown) — sonst `null`, nie 0.
 */
export function wireFabricRunProbe(input: {
  darkFactory: Pick<DarkFactory, "outcome">;
  sessions: { get(sessionId: string): { costUsd: number; tokensEst: number; metrics: { cost: string; tokens: string } } | undefined };
}): FabricRunProbe {
  return {
    outcome: (sessionId) => input.darkFactory.outcome(sessionId),
    usage: (sessionId) => {
      const record = input.sessions.get(sessionId);
      return {
        costUsd: record && record.metrics.cost !== "unknown" ? record.costUsd : null,
        tokensEst: record && record.metrics.tokens !== "unknown" ? record.tokensEst : null,
      };
    },
  };
}
