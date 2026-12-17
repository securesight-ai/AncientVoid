import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readState } from "./state.ts";
import { pluginEnv, withPluginDir, PSTACK_PROFILE } from "./pstack.ts";
import { agentGuard, readExitFile, wrapAgentTurn } from "./shell.ts";
import { END_STATES, TAIL_BYTES, LOOP_RESTARTS, s, reasonOf, sleep, workDirOf, note, save, changed } from "./run.ts";
import type { Run, LoopEnv } from "./run.ts";
import { reportProgress, finish, darkEnded } from "./progress.ts";
import { reviewStateFile, argvWithPrompt } from "./run-state.ts";
import { buildPrompt, turnBudget } from "./prompt.ts";

async function grind(run: Run, cfg: LoopEnv): Promise<void> {
  let lastExit: number | null = null;
  if (run.pstack && "error" in run.pstack) {
    run.turns += 1;
    save(run);
    note(run.ctx, "loop.broken", `ralph-hub: ${run.pstack.error}`, { source: "ralph-hub", reason: run.pstack.error, turn: run.turns, profile: PSTACK_PROFILE });
    if (run.dark) {
      await run.dark.fail("verify", run.pstack.error);
      return darkEnded(run);
    }
    finish(run, "2", run.pstack.error, "broken");
    return;
  }
  if (run.dark) {
    // K7: ein beendeter Lauf meldet nur sein Ergebnis; nichts läuft erneut.
    if (run.dark.done) {
      if (run.darkCursor?.outcome && changed(run, "end", run.darkCursor.outcome)) {
        run.dark.report(run.darkCursor.outcome);
        save(run);
      }
      darkEnded(run);
      return;
    }
    run.health = { state: "healthy" };
    if (!(await run.dark.prepare())) return darkEnded(run);
    // K7: nach grünem Arbeitsstand geht es direkt in die gespeicherte Phase.
    if (run.darkCursor!.phase !== "work") {
      await run.dark.conclude();
      if (run.dark.done || run.closed) return darkEnded(run);
    }
  }
  while (!run.closed) {
    // EPIC-P105: ein offener Slice hält die Dateien des nächsten Zugs — der Takt sieht nach seinem Merge.
    if (run.dark && (await run.dark.holding())) {
      if (run.dark.done || run.closed) return darkEnded(run);
      await sleep(cfg.ciPollMs);
      continue;
    }
    const doc = readState(run.stateFile);
    if (!doc.ok) {
      if (run.dark) {
        await run.dark.fail("verify", doc.reason === "missing" ? "State-Datei fehlt" : doc.reason, "work");
        if (run.dark.done || run.closed) return darkEnded(run);
        continue;
      }
      run.health = { state: "broken", detail: doc.reason };
      if (changed(run, "broken", doc.reason)) note(run.ctx, "loop.broken", `ralph-hub: ${doc.reason === "missing" ? "State-Datei fehlt" : doc.reason}`, { reason: doc.reason });
      await sleep(Math.max(cfg.pollMs, 1_000));
      continue;
    }
    run.last.delete("broken");
    run.health = run.paused ? { state: "degraded", detail: "pausiert" } : { state: "healthy" };
    // Fortschritt wird auch pausiert gemeldet (wie beim Beobachter): die Pause
    // stoppt nur neue Agenten-Turns, nicht die Sichtbarkeit des Zustands.
    reportProgress(run, doc.value);
    if (run.dark && END_STATES[doc.value.status]) {
      if (doc.value.status === "wartend") await run.dark.conclude();
      // Ein manueller Stopp wird nicht repariert, ein „blocked“ des Agenten schon.
      else await run.dark.fail("verify", `Ziel ${doc.value.status}: ${s(Array.isArray(doc.value.notes) ? doc.value.notes.join(" · ") : doc.value.notes, 160) ?? "Grund in notes"}`, doc.value.status === "blocked" ? "work" : undefined);
      // Nicht beendet heißt: das Gate hat neue Arbeit bestellt.
      if (run.dark.done || run.closed) return darkEnded(run);
      continue;
    }
    if (END_STATES[doc.value.status]) {
      // ADR-0113: Der Arbeitslauf startet am grünen Gate genau eine
      // Agent-Review-Session (sichtbar in der PWA) und wartet auf deren
      // Fazit, bevor er seinerseits wartend meldet. Ohne Starter oder bei
      // Startfehler bleibt das Mensch-Gate — laut benannt, nie still.
      if (run.role === "work" && doc.value.status === "wartend" && run.io.startSession && !run.review) {
        const started = await run.io.startSession({
          project: run.project,
          goal: `Ralph Agent-Review: ${run.target}`,
          options: { target: run.target, command: run.command.join(" "), role: "review", maxTurns: String(Math.min(run.maxTurns, 5)) },
        });
        if ("sessionId" in started) {
          run.review = { sessionId: started.sessionId, stateFile: reviewStateFile(run.stateFile) };
          save(run);
          note(run.ctx, "loop.review", `ralph-hub: Agent-Review gestartet (Session ${started.sessionId.slice(0, 8)}…, ADR-0113)`, { source: "ralph-hub", epic: run.target, reviewSession: started.sessionId });
          continue;
        }
        note(run.ctx, "loop.review", `ralph-hub: Agent-Review nicht startbar (${s(started.error, 120)}) — Gate bleibt Menschen-Gate`, { source: "ralph-hub", epic: run.target });
      }
      if (run.role === "work" && doc.value.status === "wartend" && run.review) {
        const review = readState(run.review.stateFile);
        if (!review.ok) {
          await sleep(cfg.pollMs);
          continue;
        }
        if (END_STATES[review.value.status]) {
          const verdict = s(review.value.notes, 200) ?? "Fazit in der Review-Session";
          const ok = review.value.status === "wartend";
          note(run.ctx, "loop.review", `ralph-hub: Agent-Review ${ok ? "grün" : `blockiert (${review.value.status})`}: ${verdict}`, { source: "ralph-hub", epic: run.target, reviewSession: run.review.sessionId, ok });
          finish(run, ok ? "1" : "2", ok ? `Gate grün, Agent-Review grün — wartet auf Abnahme` : `Agent-Review blockiert: ${verdict}`, doc.value.status);
          break;
        }
        await sleep(cfg.pollMs);
        continue;
      }
      const reason = doc.value.status === "wartend" ? "Gate grün — wartet auf Abnahme" : doc.value.status === "blocked" ? `Ziel blockiert: ${s(doc.value.notes, 160) ?? "Grund in notes"}` : "Ziel manuell gestoppt";
      finish(run, doc.value.status === "wartend" ? "1" : "2", reason, doc.value.status);
      break;
    }
    while (run.paused && !run.closed) await sleep(cfg.pollMs);
    if (run.closed || run.paused) continue;
    if (run.turns >= turnBudget(run)) {
      if (run.dark) {
        await run.dark.fail("verify", `Turn-Limit erreicht (${turnBudget(run)}) — Ziel nicht grün`, "work");
        if (run.dark.done || run.closed) return darkEnded(run);
        continue;
      }
      // ADR-0129 §3: eine Dark-Review ohne Urteil ist rot, nicht offen.
      if (run.role === "review" && run.reviewRange) {
        writeFileSync(run.stateFile, `${JSON.stringify({ ...doc.value, status: "blocked", no_verdict: true, notes: [`Review-Turn-Limit erreicht (${run.maxTurns}) ohne Urteil`] }, null, 2)}\n`);
      }
      finish(run, "2", `Turn-Limit erreicht (${run.maxTurns}) — Ziel nicht grün`, doc.value.status);
      break;
    }
    run.turns += 1;
    save(run);
    const prompt = buildPrompt(run, doc.value, lastExit);
    run.tail = "";
    let exit: number | null;
    try {
      const name = run.role === "review" ? `ralph-review-${run.target}-${run.turns}` : `ralph-${run.target}-${run.turns}`;
      const dest = run.pstack && "dest" in run.pstack ? run.pstack.dest : undefined;
      const argv = withPluginDir(argvWithPrompt(run.command, prompt), dest);
      // ADR-0129: Dark-Züge laufen ohne gh; die Hülle hält den echten Exit-Code fest.
      const guard = run.guardDir ? agentGuard(run.guardDir) : null;
      const exitFile = run.guardDir ? join(run.guardDir, `turn-${run.role}.code`) : null;
      const cwd = workDirOf(run) !== run.ctx.workdir ? workDirOf(run) : undefined;
      const env = { ...(guard?.env ?? {}), ...pluginEnv(dest) };
      run.worker = await run.ctx.spawnWorker(exitFile ? wrapAgentTurn(argv, exitFile, cwd) : argv, { name, ...(Object.keys(env).length > 0 ? { env } : {}) });
      run.worker.onStdout((chunk) => {
        run.tail = (run.tail + chunk).slice(-TAIL_BYTES);
      });
      run.worker.onStderr((chunk) => {
        run.tail = (run.tail + chunk).slice(-TAIL_BYTES);
      });
      // BUG-0259: Heartbeat während des Agenten-Turns — ein kompaktes loop.heartbeat-Event, damit ein
      // hängender Turn sichtbar bleibt und die Wiederaufnahme (K7) den letzten lebenden Zustand kennt.
      // BUG-0347: der erste Schlag kommt beim Start des Zugs (vorher 30 s Stille), mit Zug-Limit und
      // aktueller Aufgabe — die Oberfläche zeigt daraus "Zug n läuft", solange der Agent arbeitet.
      const startedAt = Date.now();
      const task = s(doc.value.current_task, 100);
      const beat = (seconds: number) =>
        note(run.ctx, "loop.heartbeat", `ralph-hub: Turn ${run.turns} läuft (${seconds} s)`, {
          source: "ralph-hub",
          epic: run.target,
          role: run.role,
          turn: run.turns,
          seconds,
          maxTurns: turnBudget(run),
          ...(task ? { task } : {}),
        });
      beat(0);
      const heartbeat = setInterval(() => beat(Math.round((Date.now() - startedAt) / 1000)), cfg.heartbeatMs);
      try {
        exit = await Promise.race([run.worker.exited().then((e) => e.code), sleep(cfg.turnTimeoutMs).then(() => null as number | null)]);
        if (exit !== null && exitFile) exit = readExitFile(exitFile) ?? exit;
      } finally {
        clearInterval(heartbeat);
      }
      if (exit === null) {
        await run.worker.kill("SIGTERM").catch(() => undefined);
        note(run.ctx, "loop.broken", `ralph-hub: Agenten-Turn ${run.turns} über Zeitlimit (${Math.round(cfg.turnTimeoutMs / 60_000)} min) — abgebrochen`, { turn: run.turns });
      }
    } catch (err) {
      note(run.ctx, "loop.broken", `ralph-hub: Agenten-Turn ${run.turns} nicht startbar (${err instanceof Error ? (err.message.split("\n")[0] ?? "").slice(0, 120) : "Fehler"})`, { turn: run.turns });
      await sleep(Math.max(cfg.pollMs, 1_000));
      continue;
    } finally {
      run.worker = null;
    }
    lastExit = exit;
    // K5: Der Prompt bleibt außen vor; die Ausgabe-Ende als Blob, das Event bleibt kompakt.
    const blob = run.tail.length > 0 ? await run.ctx.blob(run.tail).catch(() => null) : null;
    note(run.ctx, "loop.turn", `Turn ${run.turns}: Agent beendet (Exit ${exit ?? "Timeout"})`, {
      epic: run.target,
      turn: run.turns,
      exit: exit ?? undefined,
      ...(blob ? { outputBlob: blob.hash, outputBytes: blob.bytes } : {}),
    });
    save(run);
    if (run.dark && !run.closed) {
      // Kriterien einfrieren, bevor der Takt den Stand prüft — ein Sturz hier ist ein Schleifen-Sturz (Wächter), kein rotes Gate.
      run.dark.freezeCriteria();
      if (!(await run.dark.afterTurn())) return darkEnded(run);
    }
  }
}

/**
 * ADR-0133: Wächter der Schleife. Ein unerwarteter Fehler beendet keinen Lauf
 * still: Wiederanlauf ab dem gespeicherten Stand, danach laut gestört.
 */
export async function supervise(run: Run, cfg: LoopEnv): Promise<void> {
  for (let attempt = 1; !run.closed; attempt++) {
    try {
      return await grind(run, cfg);
    } catch (err) {
      if (run.closed) return;
      const reason = reasonOf(err);
      const retry = attempt <= LOOP_RESTARTS;
      run.health = { state: "broken", detail: reason };
      try {
        note(run.ctx, "loop.broken", `ralph-hub: Schleife abgestürzt (${reason}) — ${retry ? `Wiederanlauf ${attempt} von ${LOOP_RESTARTS}` : "gebe auf"}`, { reason });
        if (!retry) {
          await run.dark?.fail("verify", `Schleife abgestürzt: ${reason}`);
          return darkEnded(run);
        }
      } catch (second) {
        run.ctx.log("error", "ralph-hub: loop watchdog failed", { error: String(second) });
        if (!retry) return;
      }
      await sleep(Math.min(cfg.ciPollMs, 5_000) * attempt);
    }
  }
}
