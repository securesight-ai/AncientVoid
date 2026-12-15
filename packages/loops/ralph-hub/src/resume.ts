import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { LOOP_DARK_MODE, type Ack } from "@ancientvoid/contracts";
import { mergeMarker } from "./dark.ts";
import { materializePstack, PSTACK_PROFILE } from "./pstack.ts";
import { reasonOf, note, save } from "./run.ts";
import type { Run, LoopEnv } from "./run.ts";
import { supervise } from "./grind.ts";
import { darkRunFor } from "./dark-run-for.ts";

/**
 * ADR-0133: „Weiter“ an einem blockierten Dark-Lauf. Der Hub lässt ihn neu zu
 * (Bremsen, Tageslimit, ein Lauf pro Ziel), danach geht es auf seinem Branch weiter.
 */
export const resumeDark = async (run: Run, env: LoopEnv): Promise<Ack> => {
  if (run.reopening) return { ok: false, detail: "Wiederaufnahme läuft bereits" };
  run.reopening = true;
  try {
    await run.grinding;
    const verdict = await run.io.dark!.admit({ project: run.project, target: run.target });
    if (!verdict.ok) return { ok: false, detail: `Dark-Lauf abgelehnt: ${verdict.reason}` };
    const old = run.darkCursor!;
    if (run.closed) {
      // Zwischen Zulassung und Start beendet: den Platz gleich wieder freigeben.
      run.io.dark!.settle(old.outcome!);
      return { ok: false, detail: "kein aktiver Lauf" };
    }
    // Der Merge-Versuch von damals ist mit dem „Weiter“ eines Menschen erledigt.
    rmSync(mergeMarker(run.guardDir!), { force: true });
    run.darkCursor = {
      phase: "prepare",
      tasks: old.tasks,
      ...(old.originalBranch ? { originalBranch: old.originalBranch } : {}),
      ...(old.workDir ? { workDir: old.workDir } : {}),
      ...(old.profile ? { profile: old.profile } : {}),
      ...(old.fingerprint ? { fingerprint: old.fingerprint } : {}),
      ...(verdict.previous ? { previous: verdict.previous } : {}),
    };
    run.turns = 0;
    run.paused = false;
    run.open = true;
    run.last.clear();
    run.workDir = old.workDir ?? run.workDir;
    if (old.profile === PSTACK_PROFILE && run.guardDir) {
      mkdirSync(run.guardDir, { recursive: true });
      run.pstack = materializePstack(env.pstackDir, join(run.guardDir, "pstack"));
    }
    run.dark = darkRunFor(run, false, env);
    run.health = { state: "healthy" };
    save(run);
    note(run.ctx, "loop.recovered", "ralph-hub dark: Halt aufgehoben", { source: "ralph-hub", what: "hold" });
    note(run.ctx, "loop.recovered", "ralph-hub dark: Störungen zurückgesetzt", { source: "ralph-hub", all: true });
    note(run.ctx, "loop.command", "ralph-hub dark: Lauf wieder aufgenommen", { source: "ralph-hub", mode: LOOP_DARK_MODE, command: "resume", paused: false });
    run.grinding = supervise(run, env);
    return { ok: true, detail: "Dark-Lauf wieder aufgenommen" };
  } catch (err) {
    return { ok: false, detail: `Wiederaufnahme fehlgeschlagen: ${reasonOf(err)}` };
  } finally {
    run.reopening = false;
  }
};
