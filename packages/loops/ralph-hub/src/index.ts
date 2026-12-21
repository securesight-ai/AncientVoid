import { mkdirSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { LOOP_DARK_MODE, type Ack, type AdapterContext, type HealthReport, type LoopConnector, type LoopControlInput, type LoopIo, type LoopOnboardResult, type LoopStartSpec, type LoopTarget, type SessionHandle } from "@ancientvoid/contracts";
import { reviewFileName, type DarkCursor } from "./dark.ts";
import { buildCapabilities } from "./capabilities.ts";
import { baseSource, readinessProblems } from "./guard.ts";
import { registerVirtualTarget } from "./virtual-target.ts";
import { listTargets } from "./plan.ts";
import { materializePstack, parseProfile, pstackFingerprint, PSTACK_PROFILE } from "./pstack.ts";
import { TARGET_PATTERN, RUN_KEY, n, note, save, closeRun } from "./run.ts";
import type { Cursor, Run, LoopEnv } from "./run.ts";
import { tasksFromEpic, seedState } from "./run-state.ts";
import { supervise } from "./grind.ts";
import { darkRunFor } from "./dark-run-for.ts";
import { resumeDark } from "./resume.ts";

/**
 * Ralph im Hub (ADR-0110): der Connector treibt selbst Agenten — JEDE CLI, die einen
 * Prompt als Argument nimmt (claude, codex, pi, opencode, aider, …), läuft im
 * Session-Workdir über `ctx.spawnWorker`. Die State-Datei (Ralph-Protokoll, wie beim
 * Hermes-Runner) ist die einzige Wahrheit über Fortschritt: Der Connector sät sie aus
 * der Epic-Datei, der Agent pflegt sie, `wartend` stoppt die Schleife am Menschen-Gate.
 * Nur kompakte `loop.*`-Events (K5); CLI-Ausgabe wird gekürzt und als Blob abgelegt.
 */
export function createLoopConnector(config: Readonly<Record<string, unknown>> = {}): LoopConnector {
  const stateDirName = typeof config.stateDir === "string" && config.stateDir ? config.stateDir : ".ralph";
  const turnTimeoutMs = typeof config.turnTimeoutMs === "number" && config.turnTimeoutMs >= 10_000 ? Math.min(config.turnTimeoutMs, 24 * 3_600_000) : 3_600_000;
  const defaultMaxTurns = typeof config.maxTurns === "number" && config.maxTurns >= 1 ? Math.min(Math.floor(config.maxTurns), 1_000) : 40;
  const pollMs = 200;
  /** ADR-0129: Abfragetakt für PR und Checks (Tests stellen ihn klein). */
  const ciPollMs = typeof config.ciPollMs === "number" && config.ciPollMs >= 1 ? config.ciPollMs : 20_000;
  const gh = typeof config.ghCommand === "string" && config.ghCommand ? config.ghCommand : "gh";
  /** ADR-0141: wo Dark-Läufe ihre Worktrees anlegen; Vorgabe beim State-Verzeichnis bzw. neben dem Projekt. */
  const worktreeDirName = typeof config.worktreeDir === "string" && config.worktreeDir ? config.worktreeDir : "";
  /** ADR-0129 §7: Claude-Code-Harness-Baum der gepinnten pstack-Revision; leer = Profil fehlt laut. */
  const pstackDir = typeof config.pstackDir === "string" ? config.pstackDir : "";
  /**
   * ADR-0141: Worktrees der Dark-Läufe. Liegt das State-Verzeichnis im Projekt (Vorgabe `.ralph`), kommt der
   * Worktree daneben — ein verschachtelter Checkout im Projekt würde jedes Werkzeug des Projekts stören.
   */
  const worktreesDirOf = (project: string): string => {
    const absolute = stateDirName.includes("/") ? stateDirName : join(project, stateDirName);
    return worktreeDirName.includes("/") ? worktreeDirName : join(stateDirName.includes("/") ? absolute : join(dirname(project), `.${basename(project)}-ralph`), "dark", "worktrees");
  };
  /** BUG-0259: Heartbeat-Intervall während eines Agenten-Turns (Tests stellen ihn klein). */
  const heartbeatMs = typeof config.heartbeatMs === "number" && config.heartbeatMs >= 1 ? config.heartbeatMs : 30_000;
  const env: LoopEnv = { stateDirName, turnTimeoutMs, pollMs, ciPollMs, heartbeatMs, gh, pstackDir, worktreesDirOf };

  const runs = new Map<string, Run>();

  const CAPABILITIES = buildCapabilities(defaultMaxTurns);

  return {
    id: "ralph-hub",
    version: "0.1.0",
    capabilities: () => CAPABILITIES,
    async start(spec: LoopStartSpec, ctx: AdapterContext, io: LoopIo): Promise<SessionHandle> {
      const target = spec.options.target?.trim() ?? "";
      if (!TARGET_PATTERN.test(target)) throw new Error(`Option „target“ fehlt oder ist ungültig: „${target}“ (z. B. EPIC-P54 oder BUG-0170)`);
      const command = (spec.options.command ?? "").trim().split(/\s+/).filter(Boolean);
      if (command.length === 0) throw new Error("Option „command“ fehlt: die Agenten-CLI, die den Prompt als {prompt} oder letztes Argument nimmt");
      const maxTurns = Math.min(Math.max(Number.parseInt(spec.options.maxTurns ?? "", 10) || (spec.options.role === "review" ? 5 : defaultMaxTurns), 1), 1_000);
      const absolute = stateDirName.includes("/") ? stateDirName : join(ctx.workdir, stateDirName);
      const resumed = io.resume as Cursor | null;
      let previous: DarkCursor["previous"];
      if (spec.mode !== undefined && !CAPABILITIES.modes.includes(spec.mode)) throw new Error(`Betriebsart „${spec.mode}“ gibt es bei ralph-hub nicht (${CAPABILITIES.modes.join(", ")})`);
      const role = spec.options.role === "review" ? "review" : "work";
      const dark = spec.mode === LOOP_DARK_MODE;
      const profile = parseProfile(spec.options.profile) ?? (resumed?.dark?.profile === PSTACK_PROFILE ? PSTACK_PROFILE : null);
      if (profile && !dark) throw new Error("Profil pstack gibt es nur in der Betriebsart dark");
      const darkRun = spec.options.darkRun;
      const reviewRun = spec.options.reviewRun;
      // ADR-0141: die Review eines Dark-Laufs prüft in dessen Worktree; der Hub (der Lauf) nennt ihn.
      const reviewWorkDir = spec.options.workDir;
      if (darkRun !== undefined || reviewRun !== undefined || reviewWorkDir !== undefined) {
        if (role !== "review" || !RUN_KEY.test(darkRun ?? "") || !RUN_KEY.test(reviewRun ?? "")) throw new Error("darkRun/reviewRun gibt es nur gemeinsam an einer Dark-Review");
        if (reviewWorkDir !== undefined && !isAbsolute(reviewWorkDir)) throw new Error("workDir einer Dark-Review muss ein absoluter Pfad sein");
      }
      if (dark) {
        if (role !== "work") throw new Error("Betriebsart dark gilt nur für den Arbeitslauf");
        // T96.14: ein Fabric-Task bringt seinen Startvertrag vom Hub (nie aus den Start-Optionen).
        const contract = io.dark?.contract?.(target) ?? null;
        if (contract !== null) registerVirtualTarget(target, contract);
        if (!io.dark) throw new Error("dark braucht die Bremsen des Hubs (ADR-0129) — dieser Start hat keine");
        if (process.platform === "win32") throw new Error("dark läuft nur auf POSIX-Hosts (sh)");
        // Startvertrag: nur auf Ziele, die ein Mensch festgelegt und abgesegnet hat — und das bestätigt er ausdrücklich.
        if (!resumed?.dark) {
          if (spec.options.defined !== "true") throw new Error("Dark-Lauf: Bitte bestätigen (Option defined=true), dass Auftrag, Aufgaben, Abnahmekriterien und alle Freigaben in Epic/Ticket/PRD festgelegt und abgesegnet sind — der Lauf entscheidet nichts davon selbst");
          const open = readinessProblems(baseSource(ctx.workdir), target);
          if (open.length) throw new Error(`Dark-Lauf nicht startbereit: ${open.slice(0, 5).join("; ")}${open.length > 5 ? ` (+${open.length - 5})` : ""}`);
        }
        // Neuer Lauf: Zulassung vor jeder Wirkung. Ein Wiederanlauf mit Cursor prüft in jeder Phase selbst.
        if (!resumed?.dark) {
          const verdict = await io.dark.admit({ project: spec.project, target });
          if (!verdict.ok) throw new Error(`Dark-Lauf abgelehnt: ${verdict.reason}`);
          previous = verdict.previous;
        }
      }
      const runId = ctx.sessionId;
      // Je Dark-Lauf eigene State-Dateien: ein altes „wartend“ zählt nie als Urteil.
      const stateName = reviewRun ? reviewFileName(target, reviewRun) : role === "review" ? `${target}-review-state.json` : dark ? `${target}-dark-${runId}-state.json` : `${target}-state.json`;
      const run: Run = {
        target,
        command,
        maxTurns,
        stateFile: join(absolute, stateName),
        project: spec.project,
        io,
        ctx,
        health: { state: "degraded", detail: "noch nicht gestartet" },
        paused: resumed?.paused === true,
        closed: false,
        turns: n(resumed?.turns) ?? 0,
        last: new Map(Object.entries(resumed?.last ?? {})),
        worker: null,
        tail: "",
        review: typeof resumed?.review?.sessionId === "string" && typeof resumed.review.stateFile === "string" ? { sessionId: resumed.review.sessionId, stateFile: resumed.review.stateFile } : null,
        role,
        dark: null,
        darkCursor: dark ? (resumed?.dark ?? { phase: "prepare", tasks: tasksFromEpic(ctx.workdir, target, true), ...(previous ? { previous } : {}) }) : null,
        goal: spec.goal ?? null,
        open: resumed?.open !== false,
        grinding: Promise.resolve(),
        reopening: false,
        briefFile: darkRun ? join(absolute, "dark", darkRun, `brief-${reviewRun}.json`) : null,
        guardDir: dark ? join(absolute, "dark", runId) : darkRun ? join(absolute, "dark", darkRun) : null,
        reviewRange: darkRun ? (spec.options.reviewRange ?? "").replace(/[^0-9a-f.]/g, "") || null : null,
        workDir: reviewWorkDir ?? resumed?.dark?.workDir ?? ctx.workdir,
        pstack: null,
      };
      if (profile && run.guardDir) {
        mkdirSync(run.guardDir, { recursive: true });
        run.pstack = materializePstack(pstackDir, join(run.guardDir, "pstack"));
        if (run.darkCursor) {
          run.darkCursor.profile = PSTACK_PROFILE;
          run.darkCursor.fingerprint = run.pstack && "fingerprint" in run.pstack ? run.pstack.fingerprint : pstackFingerprint();
        }
      }
      if (dark) {
        run.dark = darkRunFor(run, spec.options.existing === "fresh", env);
        save(run);
        if (!run.dark.done) {
          note(ctx, "loop.info", `ralph-hub: Dark-Lauf ${target} (ohne Menschen, Merge nur durch den Hub)`, {
            source: "ralph-hub",
            epic: target,
            mode: LOOP_DARK_MODE,
            ...(profile ? { profile: PSTACK_PROFILE, fingerprint: run.darkCursor?.fingerprint ?? pstackFingerprint() } : {}),
          });
        }
      }
      // Ein beendeter Lauf rührt nach einem Neustart nichts mehr an — auch keine State-Datei,
      // die inzwischen ein neuer Lauf am selben Ziel benutzen kann.
      if (!run.open) run.health = { state: "degraded", detail: "Lauf beendet" };
      else if (!dark || !run.dark!.done) seedState(run);
      runs.set(ctx.sessionId, run);
      ctx.signal.addEventListener("abort", () => closeRun(runs.get(ctx.sessionId) ?? run), { once: true });
      if (run.open) run.grinding = supervise(run, env);
      return { sessionId: ctx.sessionId, meta: { target, turns: run.turns, ...(run.paused ? { paused: true } : {}), ...(dark ? { mode: LOOP_DARK_MODE } : {}) } };
    },
    async control(handle: SessionHandle, input: LoopControlInput): Promise<Ack> {
      if (input.kind !== "pause" && input.kind !== "resume") {
        return { ok: false, detail: `Befehl „${input.kind}“ gibt es nicht: ralph-hub kennt nur pause/resume` };
      }
      const run = runs.get(handle.sessionId);
      if (!run || run.closed) return { ok: false, detail: "kein aktiver Lauf" };
      if (input.kind === "resume" && run.dark?.done && run.darkCursor?.outcome?.result === "blocked") return resumeDark(run, env);
      run.paused = input.kind === "pause";
      save(run);
      // BUG-0348: gemeldet sofort — der nächste Fortschritt käme sonst erst mit dem Ende des laufenden Zugs.
      note(run.ctx, "loop.command", `ralph-hub: ${run.paused ? "pausiert" : "fortgesetzt"}`, { source: "ralph-hub", epic: run.target, command: input.kind, paused: run.paused });
      return { ok: true, detail: run.paused ? "pausiert — der laufende Agenten-Turn endet, danach keine neuen" : "fortgesetzt" };
    },
    async status(handle: SessionHandle): Promise<HealthReport> {
      const run = runs.get(handle.sessionId);
      return !run || run.closed ? { state: "down", detail: "getrennt" } : run.health;
    },
    async onboard(): Promise<LoopOnboardResult> {
      return { ok: false, detail: "ralph-hub braucht keine Einrichtung pro Repo" };
    },
    /** ADR-0142: die Dokumente des Projekts als Ziele — Epics mit Aufgaben, Bugs, ADRs, PRD. Ein Lesefehler lässt Einträge weg, nie den Wurf. */
    async listTargets(project: string): Promise<LoopTarget[]> {
      return listTargets(project);
    },
    resumesAfterRestart(spec: LoopStartSpec, cursor: unknown): boolean {
      // Ein Dark-Lauf ist nie „fertig und vergessen“: auch blockiert muss er „Weiter“ annehmen.
      // Alle anderen nur, solange sie offen sind (Dark-Reviews von vor ADR-0133 ohne Vermerk).
      const open = (cursor as Cursor | null)?.open;
      return spec.mode === LOOP_DARK_MODE || open === true || (spec.options.darkRun !== undefined && open !== false);
    },
    async stop(handle: SessionHandle): Promise<void> {
      const run = runs.get(handle.sessionId);
      if (!run) return;
      // Gestoppt ist ein Ergebnis (anders als ein Hub-Neustart): Platz freigeben. Der Hub bricht
      // vorher das Signal ab — ein dann nicht mehr abschaltbarer Auto-Merge wird laut gemeldet.
      if (run.dark) await run.dark.abandon("Session gestoppt");
      closeRun(run);
    },
  };
}
