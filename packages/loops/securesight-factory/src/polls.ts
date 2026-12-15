import { watch, type FSWatcher } from "node:fs";
import { join } from "node:path";
import type { AdapterContext } from "@ancientvoid/contracts";
import { listDirs, listFiles, readJson, tailLines, under } from "./files.ts";
import { KEEP_KEYS, KEEP_NOTIFIED, MAX_LINES_PER_POLL, TRANSCRIPT_SCHEMAS, compact, n, obj, runFactory, runSupervisor, s } from "./support.ts";
import type { FactoryEnv, Run } from "./support.ts";

export function createPolls(env: FactoryEnv) {
  const { python, factoryBin, staleAfterS, hermesDir } = env;

  const note = (ctx: AdapterContext, kind: string, summary: string, payload: Record<string, unknown>) =>
    ctx.emit({ type: "system", summary: summary.slice(0, 200), payload: { loop: "securesight-factory", kind, ...payload } });
  const save = (run: Run) => run.io.saveCursor({ offsets: run.cursor.offsets, notified: run.cursor.notified, last: Object.fromEntries([...run.last].slice(-KEEP_KEYS)) });
  const changed = (run: Run, key: string, value: unknown): boolean => {
    const next = JSON.stringify(value);
    if (run.last.get(key) === next) return false;
    run.last.delete(key);
    run.last.set(key, next);
    save(run);
    return true;
  };
  const broken = (run: Run, ctx: AdapterContext, key: string, reason: string) => {
    if (changed(run, `broken:${key}`, reason)) note(ctx, "loop.broken", `securesight: ${reason}`, { reason });
  };

  /** Eine Störung, die eben noch gemeldet war, ist weg: die Oberfläche nimmt die Warnung zurück. */
  const recovered = (run: Run, ctx: AdapterContext, key: string) => {
    const reason = run.last.get(`broken:${key}`);
    if (reason === undefined) return;
    run.last.delete(`broken:${key}`);
    save(run);
    note(ctx, "loop.recovered", `securesight: ${key} wieder in Ordnung`, { reason: JSON.parse(reason) as string });
  };

  async function pollSupervisor(run: Run, ctx: AdapterContext): Promise<void> {
    const r = await runSupervisor(python, run.root);
    const j = r.json;
    if (!j || ![0, 3, 4].includes(r.exit)) {
      run.health = { state: "broken", detail: r.error ?? `Supervisor-Status unbekannt (Exit ${r.exit})` };
      broken(run, ctx, "supervisor", run.health.detail ?? "Supervisor-Status unbekannt");
      return;
    }
    if (j.schema_version !== "1") {
      run.health = { state: "broken", detail: `Supervisor-Schema ${String(j.schema_version)} statt 1` };
      broken(run, ctx, "supervisor", run.health.detail ?? "");
      return;
    }
    recovered(run, ctx, "supervisor");
    const iteration = obj(j.iteration);
    const hold = obj(j.human_hold);
    const gates = obj(j.last_gates);
    const watchdog = obj(j.watchdog);
    const info = compact({ mode: s(j.mode, 40), iteration: s(iteration.id, 60), iterationStatus: s(iteration.status, 40), watchdog: watchdog.running === true ? "läuft" : "steht" });
    if (changed(run, "info", info)) note(ctx, "loop.info", `securesight: ${info.mode ?? "?"} · Iteration ${info.iteration ?? "?"} ${info.iterationStatus ?? ""}`.trim(), { ...info, status: "online" });
    if (gates.result !== undefined && changed(run, "gates", gates)) {
      note(ctx, "loop.progress", `Prüfungen: ${s(gates.result, 40) ?? "?"}`, { gate: compact({ name: "gates", state: s(gates.result, 40), detail: s(gates.at, 40) }) });
    }
    if (r.exit === 4) {
      run.health = { state: "broken", detail: "Watchdog ausgefallen" };
      broken(run, ctx, "watchdog", "Watchdog ausgefallen");
    } else if (r.exit === 3 || hold.active === true) {
      const reason = s(hold.reason, 200) ?? "ohne Angabe";
      run.health = { state: "degraded", detail: `Mensch gefragt: ${reason}` };
      if (changed(run, "hold", reason)) note(ctx, "loop.hold", `securesight wartet auf eine Person: ${reason}`, { reason });
    } else {
      run.health = { state: "healthy" };
      if (run.last.delete("hold")) {
        save(run);
        note(ctx, "loop.recovered", "securesight: keine Person mehr gefragt", { what: "hold" });
      }
      recovered(run, ctx, "watchdog");
    }
  }

  async function pollNotify(run: Run, ctx: AdapterContext): Promise<void> {
    const names = await listFiles(under(run.root, ".harness", "notify"), /^[\w.-]+\.json$/);
    let touched = false;
    for (const name of names) {
      if (run.cursor.notified.includes(name)) continue;
      const doc = await readJson(under(run.root, ".harness", "notify", name));
      if (!doc.ok) {
        if (doc.reason === "invalid") broken(run, ctx, `notify:${name}`, `Benachrichtigung ${name} ist kein gültiges JSON`);
        continue; // eine halb geschriebene Datei wird beim nächsten Durchlauf erneut versucht
      }
      const v = doc.value;
      if (v.schema_version !== "1") {
        broken(run, ctx, `notify:${name}`, `Benachrichtigung ${name}: Schema ${String(v.schema_version)} statt 1`);
      } else {
        note(ctx, "loop.notify", `Eskalation ${s(v.escalation_level, 20) ?? "?"}: ${s(v.reason_ref, 120) ?? name}`, compact({ level: s(v.escalation_level, 20), reason: s(v.reason_ref, 200), at: s(v.at, 40), run: s(v.run_id, 80) }));
      }
      run.cursor.notified = [...run.cursor.notified, name].slice(-KEEP_NOTIFIED);
      touched = true;
    }
    if (touched) save(run);
  }

  async function pollTranscript(run: Run, ctx: AdapterContext): Promise<void> {
    const dir = under(run.root, ".harness", "transcript");
    let budget = MAX_LINES_PER_POLL;
    let touched = false;
    for (const name of await listFiles(dir, /^[\w.-]+\.ndjson$/)) {
      if (budget <= 0) break;
      const known = run.cursor.offsets[name];
      const tail = await tailLines(under(dir, name), known ?? (run.seeding ? null : 0), budget);
      const lines = tail.lines;
      const consumed = tail.offset;
      budget -= lines.length;
      for (const line of lines) {
        if (!line.trim()) continue;
        let rec: Record<string, unknown>;
        try {
          rec = obj(JSON.parse(line));
        } catch {
          broken(run, ctx, `transcript:${name}`, `Transcript ${name}: Zeile ist kein JSON`);
          continue;
        }
        if (!TRANSCRIPT_SCHEMAS.includes(String(rec.schema_version))) {
          broken(run, ctx, `transcript:${name}`, `Transcript ${name}: Schema ${String(rec.schema_version)} unbekannt`);
          continue;
        }
        const detail = s(rec.detail, 180) ?? "";
        note(ctx, "loop.transcript", `${s(rec.role, 12) ?? "?"}/${s(rec.kind, 30) ?? "?"}: ${detail}`, compact({ session: s(rec.session, 80), seq: n(rec.seq), at: s(rec.at, 40), role: s(rec.role, 12), kindOf: s(rec.kind, 30), source: s(rec.source, 40), detail }));
      }
      if (known !== consumed) {
        run.cursor.offsets[name] = consumed;
        touched = true;
      }
    }
    if (touched) save(run);
  }

  async function pollProgress(run: Run, ctx: AdapterContext): Promise<void> {
    // Seit der Umbenennung (Iteration 0055) liegt der Fahrplan unter .factory/, ältere Projekte haben noch .harnez/.
    let doc = await readJson(under(run.root, ".factory", "progress.json"));
    if (!doc.ok && doc.reason === "missing") doc = await readJson(under(run.root, ".harnez", "progress.json"));
    if (!doc.ok) {
      if (doc.reason === "invalid") broken(run, ctx, "progress", "progress.json ist kein gültiges JSON");
      return;
    }
    recovered(run, ctx, "progress");
    const v = doc.value;
    if (v.schema_version !== "1") return broken(run, ctx, "progress", `progress.json: Schema ${String(v.schema_version)} statt 1`);
    const now = obj(v.now);
    const payload = compact({ done: n(v.done), total: n(v.total), phase: s(now.phase, 40), feature: s(now.story, 100), step: s(now.task, 100) });
    if (changed(run, "progress", payload)) note(ctx, "loop.progress", `${payload.done ?? 0} von ${payload.total ?? 0} Aufgaben${payload.phase ? ` · ${payload.phase}` : ""}`, { source: "factory", ...payload });
  }

  async function pollHermes(run: Run, ctx: AdapterContext): Promise<void> {
    if (run.orchestrator !== "hermes" || !run.epic) return;
    const doc = await readJson(join(hermesDir, `${run.epic}-state.json`));
    if (!doc.ok) {
      broken(run, ctx, "hermes", doc.reason === "missing" ? `Hermes-Zustand für „${run.epic}“ nicht gefunden` : "Hermes-Zustand ist kein gültiges JSON");
      return;
    }
    recovered(run, ctx, "hermes");
    const v = doc.value;
    // Freigaben des Orchestrators: Hermes schreibt `user_gates` (früher `user-gates`) als { push: false, note: "…" }.
    const gates = obj(v.user_gates ?? v["user-gates"]);
    const userGates = Object.fromEntries(Object.entries(gates).flatMap(([k, val]) => (typeof val === "boolean" ? [[k.slice(0, 40), val]] : [])).slice(0, 8));
    const payload = compact({ done: n(v.tasks_done), total: n(v.tasks_total), status: s(v.status, 40), step: s(v.current_task, 100), gateFails: n(v.gate_fails), userGates: Object.keys(userGates).length > 0 ? userGates : undefined, gateNote: s(gates.note, 200) });
    if (changed(run, "hermes", payload)) note(ctx, "loop.progress", `Hermes ${payload.status ?? "?"}: ${payload.done ?? 0} von ${payload.total ?? 0}`, { source: "hermes", epic: run.epic, ...payload });
  }

  async function pollProgressShow(run: Run, ctx: AdapterContext): Promise<void> {
    const r = await runFactory(factoryBin, run.root, ["progress", "show"]);
    if (r.exit !== 0 || !r.json) {
      run.progressOk = false;
      run.health = { state: "broken", detail: r.error ?? `factory progress show unlesbar (Exit ${r.exit})` };
      broken(run, ctx, "progress-show", run.health.detail ?? "factory progress show unlesbar");
      return;
    }
    const v = r.json;
    if (v.schema_version !== "1") {
      run.progressOk = false;
      run.health = { state: "broken", detail: `factory progress show: Schema ${String(v.schema_version)} statt 1` };
      broken(run, ctx, "progress-show", run.health.detail ?? "");
      return;
    }
    recovered(run, ctx, "progress-show");
    run.progressOk = true;
    const now = obj(v.now);
    const payload = compact({ done: n(v.done), total: n(v.total), phase: s(now.phase, 40), feature: s(now.story, 100), step: s(now.task, 100) });
    if (changed(run, "progress", payload)) note(ctx, "loop.progress", `${payload.done ?? 0} von ${payload.total ?? 0} Aufgaben${payload.phase ? ` · ${payload.phase}` : ""}`, { source: "factory", ...payload });
  }

  async function pollLaufStatus(run: Run, ctx: AdapterContext): Promise<void> {
    const doc = await readJson(under(run.root, ".factory", "lauf-status.json"));
    if (!doc.ok) {
      if (doc.reason === "missing") {
        if (run.progressOk) run.health = { state: "healthy" }; // lesbares Projekt, noch kein Lauf
        return;
      }
      return broken(run, ctx, "lauf-status", "lauf-status.json ist kein gültiges JSON");
    }
    recovered(run, ctx, "lauf-status");
    const v = doc.value;
    if (v.schema_version !== "1") return broken(run, ctx, "lauf-status", `lauf-status.json: Schema ${String(v.schema_version)} statt 1`);
    const hb = n(v.heartbeat_at);
    const payload = compact({ task: s(v.task, 100), phase: s(v.phase, 40) });
    if (changed(run, "lauf", payload)) note(ctx, "loop.info", `Lauf ${payload.task ?? "?"} · Phase ${payload.phase ?? "?"}`, { source: "lauf-status", ...payload });
    if (hb !== undefined) {
      const age = Math.max(0, Math.floor(Date.now() / 1000 - hb));
      if (age > staleAfterS) {
        const reason = `wartet ohne Fortschritt (Heartbeat ${age} s alt, Phase ${payload.phase ?? "?"})`;
        if (run.progressOk) run.health = { state: "degraded", detail: reason }; // broken (progress show) wird nie maskiert
        if (changed(run, "stale", reason)) note(ctx, "loop.hold", `securesight: ${reason}`, { reason });
        return;
      }
      if (run.last.delete("stale")) {
        save(run);
        note(ctx, "loop.recovered", "securesight: Heartbeat wieder frisch", { what: "stale" });
      }
    }
    if (run.progressOk) run.health = { state: "healthy" };
  }

  async function pollEvidence(run: Run, ctx: AdapterContext): Promise<void> {
    const dir = under(run.root, ".factory", "evidence");
    let touched = false;
    for (const name of await listFiles(dir, /^(bootstrap|lauf-ende)-fehler\.json$/)) {
      if (run.cursor.notified.includes(name)) continue;
      const doc = await readJson(under(dir, name));
      if (!doc.ok) {
        if (doc.reason === "invalid") broken(run, ctx, `evidence:${name}`, `Fehlerbeleg ${name} ist kein gültiges JSON`);
        continue;
      }
      const v = doc.value;
      if (v.schema_version !== "1") {
        broken(run, ctx, `evidence:${name}`, `Fehlerbeleg ${name}: Schema ${String(v.schema_version)} statt 1`);
      } else {
        const art = name === "bootstrap-fehler.json" ? "Bootstrap" : "Lauf-Ende";
        note(ctx, "loop.notify", `Fehlerbeleg ${art}: ${s(v.grund, 120) ?? "?"}`, compact({ level: "factory", reason: s(v.grund, 200), at: s(v.zeit, 40), fundstelle: s(v.fundstelle, 120) }));
      }
      run.cursor.notified = [...run.cursor.notified, name].slice(-KEEP_NOTIFIED);
      touched = true;
    }
    // EPIC-P96 T96.13b: Fabric-Harness-Bundles (Hub liest, schreibt nie).
    const fabricRoot = under(dir, "fabric");
    for (const attempt of await listDirs(fabricRoot)) {
      if (!/^[a-z][a-z0-9-]{0,63}$/.test(attempt)) continue;
      const key = `fabric:${attempt}:bundle.json`;
      if (run.cursor.notified.includes(key)) continue;
      const doc = await readJson(under(fabricRoot, attempt, "bundle.json"));
      if (!doc.ok) {
        if (doc.reason === "invalid") {
          broken(run, ctx, `fabric:${attempt}`, `Fabric-Bundle ${attempt} ist kein gültiges JSON`);
        }
        continue;
      }
      const v = doc.value;
      if (v.schemaVersion !== 1) {
        broken(run, ctx, `fabric:${attempt}`, `Fabric-Bundle ${attempt}: schemaVersion ${String(v.schemaVersion)} statt 1`);
      } else {
        const emissions = Array.isArray(v.emissions) ? v.emissions.length : 0;
        note(
          ctx,
          "loop.info",
          `Fabric-Harness ${attempt}: ${emissions} Emissionen · capture=${s(v.captureStatus, 40) ?? "?"}`,
          compact({
            source: "fabric-harness",
            attemptId: attempt,
            emissions,
            captureStatus: s(v.captureStatus, 40),
            syncStatus: s(v.syncStatus, 40),
            profile: s(v.profile, 40),
          }),
        );
      }
      run.cursor.notified = [...run.cursor.notified, key].slice(-KEEP_NOTIFIED);
      touched = true;
    }
    if (touched) save(run);
  }

  async function pollIntake(run: Run, ctx: AdapterContext): Promise<void> {
    const doc = await readJson(under(run.root, ".factory", "intake", "state.json"));
    if (!doc.ok) {
      if (doc.reason === "invalid") broken(run, ctx, "intake", "intake/state.json ist kein gültiges JSON");
      return;
    }
    recovered(run, ctx, "intake");
    const v = doc.value;
    if (v.schema_version !== "1") return broken(run, ctx, "intake", `intake/state.json: Schema ${String(v.schema_version)} statt 1`);
    const payload = compact({ status: s(v.status, 40), ready: v.execution_ready === true, next: s(v.next_action, 120) });
    if (changed(run, "intake", payload)) note(ctx, "loop.info", `Intake: ${payload.status ?? "?"}${payload.ready ? " · ausführungsbereit" : ""}`, { source: "intake", ...payload });
  }

  /**
   * Zwei Takte: Dateien sind billig und müssen live wirken — sie werden beim Ändern
   * (fs.watch) und sonst alle 2 s gelesen. Prozesse (Supervisor im Modus repo, factory-CLI
   * im Modus project) laufen im `pollMs`-Takt.
   */
  async function sweep(run: Run, ctx: AdapterContext, group: "slow" | "fast"): Promise<void> {
    if (run.busy[group] || run.closed) return;
    run.busy[group] = true;
    try {
      // Jede Quelle für sich: fällt eine aus, zeigen die anderen weiter (Regel 6: der Ausfall wird sichtbar, nicht still).
      const steps: [string, () => Promise<void>][] =
        run.mode === "repo"
          ? group === "slow"
            ? [["supervisor", () => pollSupervisor(run, ctx)], ["hermes", () => pollHermes(run, ctx)]]
            : [["notify", () => pollNotify(run, ctx)], ["transcript", () => pollTranscript(run, ctx)], ["progress", () => pollProgress(run, ctx)]]
          : group === "slow"
            ? [["progress-show", () => pollProgressShow(run, ctx)], ["lauf-status", () => pollLaufStatus(run, ctx)]]
            : [["evidence", () => pollEvidence(run, ctx)], ["intake", () => pollIntake(run, ctx)]];
      for (const [name, step] of steps) {
        try {
          await step();
        } catch (err) {
          broken(run, ctx, `read:${name}`, `${name} nicht lesbar: ${err instanceof Error ? err.message : String(err)}`.slice(0, 180));
        }
      }
    } finally {
      run.busy[group] = false;
    }
  }

  /** Beobachtet die Verzeichnisse; fehlt eines noch, greift der 2-s-Takt. Gibt eine Funktion zum Schließen zurück. */
  function watchFiles(run: Run, ctx: AdapterContext): () => void {
    let debounce: NodeJS.Timeout | null = null;
    const kick = () => {
      if (debounce) return;
      debounce = setTimeout(() => {
        debounce = null;
        void sweep(run, ctx, "fast");
      }, 40);
    };
    const watchers: FSWatcher[] = [];
    const dirs: string[][] =
      run.mode === "repo" ? [[".harness", "notify"], [".harness", "transcript"], [".factory"], [".harnez"]] : [[".factory"], [".factory", "evidence"]];
    for (const dir of dirs) {
      try {
        watchers.push(watch(under(run.root, ...dir), kick));
      } catch {
        /* Verzeichnis gibt es (noch) nicht */
      }
    }
    return () => {
      if (debounce) clearTimeout(debounce);
      for (const w of watchers) w.close();
    };
  }

  const closeRun = (run: Run) => {
    run.closed = true;
    for (const t of run.timers) clearInterval(t);
    run.closeWatch?.();
  };

  return { sweep, watchFiles, closeRun };
}
