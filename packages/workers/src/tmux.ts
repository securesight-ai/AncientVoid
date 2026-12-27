import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { symlink, readFile, stat, mkdir, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { type WorkerProcess, type WorkerRunner, type WorkerInfo, type WorkerSpec } from "@ancientvoid/contracts";
import { readPaneIdentity, listPaneStates, isPaneEnded, isPaneDead, isPaneMine, killSessionIfOurs } from "./tmux-panes.ts";
import { SAFE_ENV_KEY, RESERVED_ENV_KEYS, SAFE_MARKER_VALUE, shellQuote, execTmux, stdinPath, pipeWriter, offsetPath, scrubFile, FileTailer } from "./tmux-io.ts";
export const TMUX_PREFIX = "ancientvoid-";
export { scrubFile };

/** Die letzte Logzeile eines Workers: der Wrapper meldet damit den Exit-Code. */
const EXIT_MARKER = /__ANCIENTVOID_EXIT__(\d+)\s*$/;

/** BUG-0487: Abstand der gemeinsamen Lebendprüfung aller beobachteten Panes (ein tmux-Aufruf). */
const PANE_POLL_MS = 2000;







/**
 * tmux-backed WorkerRunner (ADR-P0-3): workers survive daemon restarts and
 * are attachable for emergency debugging (`tmux attach -t ancientvoid-<session>`).
 * Pane output is captured via pipe-pane into a log file the WorkerProcess tails.
 */
export class TmuxRunner implements WorkerRunner {
  readonly kind = "tmux";

  private readonly logDir: string;
  /** BUG-0019: every hub shares the user's default tmux server. A worker
   * carries its owner as the session option `@ancientvoid_owner`; list() and
   * reapOrphans() only see the workers of this runner, so a second hub
   * (tests, E2E, another data dir) never kills a live worker it does not
   * own. Workers without the option are foreign too. */
  readonly owner: string;

  /** BUG-0487: beobachtete Panes (Ziel `%<id>`), ihre PID und was bei ihrem Ende zu tun ist. */
  private readonly watched = new Map<string, { pid: number | undefined; onGone: () => void }>();
  private pollTimer: NodeJS.Timeout | undefined;
  private polling = false;

  /** T17.6: fallback paths (no marker) are reported here — the heuristic
   * stays visible until T12.5 has proven the marker path broadly. */
  private readonly log: ((level: "info" | "warn", msg: string, fields?: Record<string, unknown>) => void) | undefined;

  constructor(
    logDir: string,
    owner?: string,
    log?: (level: "info" | "warn", msg: string, fields?: Record<string, unknown>) => void,
  ) {
    this.logDir = logDir;
    this.owner = owner ?? createHash("sha256").update(resolve(logDir)).digest("hex").slice(0, 16);
    this.log = log;
  }

  private fullName(name: string): string {
    return name.startsWith(TMUX_PREFIX) ? name : `${TMUX_PREFIX}${name}`;
  }

  async isAvailable(): Promise<boolean> {
    const res = await execTmux(["-V"]).catch(() => null);
    return res !== null && res.code === 0;
  }

  async spawn(spec: WorkerSpec): Promise<WorkerProcess> {
    // Validated FIRST, before any I/O: a rejected env key must never reach
    // tmux, and reachability shouldn't depend on tmux being installed.
    for (const key of Object.keys(spec.env ?? {})) {
      if (!SAFE_ENV_KEY.test(key)) {
        throw new Error(`TmuxRunner: invalid environment variable name "${key}" — refusing to spawn (shell-injection guard)`);
      }
    }
    // T17.5 (AC-P17-4): marker keys are the hub's — an adapter or client
    // trying to set them would fake worker identity. Same fail-loud pattern.
    for (const key of Object.keys(spec.env ?? {})) {
      if (RESERVED_ENV_KEYS.has(key)) {
        throw new Error(`TmuxRunner: env key "${key}" is reserved for hub markers — refusing to spawn (identity-injection guard)`);
      }
    }
    const sessionId = spec.sessionId ?? spec.name;
    if (!SAFE_MARKER_VALUE.test(sessionId)) {
      throw new Error(`TmuxRunner: marker value "${sessionId}" is not a hub-internal id — refusing to spawn (marker-injection guard)`);
    }
    const workerId = randomUUID();

    await mkdir(this.logDir, { recursive: true });
    const full = this.fullName(spec.name ?? "session");
    // BUG-0157: Log/Offset/FIFO je Generation (workerId) — ein Nachfolger unter
    // demselben Namen schreibt nie in die Dateien eines alten Handles, und ein
    // alter Handle liest nie den Nachfolger. `<full>.log` bleibt als
    // Latest-Symlink für Diagnosepfad und Legacy-Adoption erhalten.
    const logPath = join(this.logDir, `${full}.${workerId.slice(0, 8)}.log`);

    // Clean any stale session/log from a previous run with the same name
    // (pre-BUG-0157 generations kept their log under the plain name).
    await execTmux(["kill-session", "-t", full]).catch(() => undefined);
    const legacyLog = join(this.logDir, `${full}.log`);
    await rm(legacyLog, { force: true });
    await rm(offsetPath(legacyLog), { force: true });
    await rm(stdinPath(legacyLog), { force: true });
    await rm(offsetPath(logPath), { force: true });
    await rm(stdinPath(logPath), { force: true });

    const cmdLine = spec.cmd
      .map((a) => (/^[\w./=@%^+:-]+$/.test(a) ? a : shellQuote(a)))
      .join(" ");
    const envPrefix = Object.entries(spec.env ?? {})
      .map(([k, v]) => `${k}=${shellQuote(v)}`)
      .join(" ");
    // Die Pane-Kommandozeile laeuft durch tmux' default-shell — das ist die
    // Login-Shell des Nutzers (z. B. fish, wo `$?` und POSIX-Quote-Nesting
    // ungueltig sind: das Pane starb beim Spawn). Der Wrapper steckt deshalb in
    // einer Datei, und der Shell wird nur `sh <datei>` uebergeben — das versteht
    // jede Shell gleich.
    let wrapperBody: string;
    if (spec.stdin === "pipe") {
      // T7.2: stdin from a FIFO the pane itself holds open read-write (fd 3):
      // writers (this hub, the next one after a restart) come and go without
      // the worker ever seeing EOF, and nothing is echoed or cut at the
      // terminal's 4 KB line limit. POSIX sh, whatever the user's shell is.
      const fifo = stdinPath(logPath);
      const mk = await new Promise<number>((done) => spawn("mkfifo", ["-m", "600", fifo]).on("exit", (code) => done(code ?? 1)));
      if (mk !== 0) throw new Error(`tmux spawn failed: mkfifo ${fifo}`);
      wrapperBody = `exec 3<>${shellQuote(fifo)}; env ${envPrefix} ${cmdLine} <&3; echo "__ANCIENTVOID_EXIT__$?"`;
    } else {
      wrapperBody = `env ${envPrefix} ${cmdLine}; echo "__ANCIENTVOID_EXIT__$?"`;
    }
    const wrapperPath = `${logPath}.sh`;
    await writeFile(wrapperPath, `#!/bin/sh
${wrapperBody}
`, { mode: 0o700 });
    const shellCmd = `sh ${shellQuote(wrapperPath)}`;

    // 1. Create the session with a placeholder — so options can be applied
    //    BEFORE the real command runs (no remain-on-exit race for short cmds).
    const res = await execTmux([
      "new-session",
      "-d",
      "-s",
      full,
      "-c",
      spec.cwd,
      "-x",
      String(spec.cols ?? 220),
      "-y",
      String(spec.rows ?? 50),
      "sleep 300",
    ]);
    if (res.code !== 0) {
      throw new Error(`tmux spawn failed: ${res.stderr.trim()}`);
    }
    try {
      await execTmux(["set-option", "-t", full, "@ancientvoid_owner", this.owner]);
      // BUG-0034: where this worker's logs live — a prune recognizes an
      // orphan in the default server by its log dir being gone.
      await execTmux(["set-option", "-t", full, "@ancientvoid_logdir", this.logDir]);
      // T17.5/ADR-0037: stable identity for adoption (T17.6) and prune.
      // Session OPTION (readable via list-sessions -F — what list(), adopt()
      // and orphans read) AND pane ENV (inherited by the respawned process,
      // readable via /proc/<pid>/environ and by the worker itself).
      await execTmux(["set-option", "-t", full, "@ancientvoid_session", sessionId]);
      await execTmux(["set-option", "-t", full, "@ancientvoid_worker", workerId]);
      // BUG-0157: der Generations-Logpfad dieser Spawn-Generation — Adoption
      // und Diagnose finden ihn hier, nicht über den wiederverwendbaren Namen.
      await execTmux(["set-option", "-t", full, "@ancientvoid_log", logPath]);
      await execTmux(["set-environment", "-t", full, "ANCIENTVOID_SESSION_ID", sessionId]);
      await execTmux(["set-environment", "-t", full, "ANCIENTVOID_WORKER_ID", workerId]);
      // 2. Keep the pane after exit so pipe-pane can flush the tail reliably.
      await execTmux(["set-option", "-t", full, "remain-on-exit", "on"]);
      // Create the log before the asynchronous pipe and the filesystem watcher start.
      await writeFile(logPath, "", { flag: "a" });
      await execTmux(["pipe-pane", "-t", full, "-o", `cat >> ${shellQuote(logPath)}`]);
      // 4. Swap the placeholder for the real command.
      await execTmux(["respawn-pane", "-k", "-t", full, "-c", spec.cwd, shellCmd]);
      // Latest-Symlink für den bisherigen Diagnosepfad (`<name>.log`).
      await rm(legacyLog, { force: true });
      await symlink(basename(logPath), legacyLog).catch(() => undefined);
    } catch (err) {
      await execTmux(["kill-session", "-t", full]).catch(() => undefined);
      throw err;
    }

    return this.track(full, logPath, 0, spec.stdin === "pipe");
  }

  /**
   * T5.6 / ADR-0014: take over a worker this runner owns that survived a hub
   * restart. Output continues after the last line the previous hub
   * delivered. Null when there is no such worker.
   */
  async adopt(sessionId: string): Promise<WorkerProcess | null> {
    // T17.6/ADR-0037: the @ancientvoid_session marker is the primary identity —
    // the tmux session name is only the fallback (pre-T17.5 worker) and
    // that fallback is logged, never silent.
    const workers = await this.list();
    const marked = workers.find((w) => w.sessionId === sessionId) ?? null;
    const target = marked ?? workers.find((w) => w.fullName === this.fullName(sessionId)) ?? null;
    if (!target) return null;
    if (!marked) {
      this.log?.("warn", "adopt without @ancientvoid_session marker — fell back to name heuristic", { sessionId, fullName: target.fullName });
    }
    const full = target.fullName;
    // BUG-0157: der Marker nennt den Generations-Logpfad (pipe-pane hält
    // den Spawn-Zeit-Pfad). Fallback ohne Marker: der alte Namenspfad.
    let logPath = target.log ?? join(this.logDir, `${full}.log`);
    // A renamed session keeps writing its ORIGINAL log (pipe-pane holds the
    // spawn-time path). When the renamed path is missing, the marker lets us
    // look under the original name — without this, adopting a renamed
    // worker would crash on a log that never existed.
    if (
      !(await stat(logPath).then(
        () => true,
        () => false,
      )) &&
      target.fullName !== this.fullName(sessionId)
    ) {
      const original = join(this.logDir, `${this.fullName(sessionId)}.log`);
      if (
        await stat(original).then(
          () => true,
          () => false,
        )
      ) {
        logPath = original;
        this.log?.("info", "adopted a renamed worker — following its original log", { sessionId, fullName: target.fullName });
      }
    }
    const saved = Number(await readFile(offsetPath(logPath), "utf8").catch(() => "0"));
    const piped = await stat(stdinPath(logPath)).then(
      (s) => s.isFIFO(),
      () => false,
    );
    return this.track(full, logPath, Number.isFinite(saved) && saved > 0 ? saved : 0, piped);
  }

  private async track(full: string, logPath: string, startOffset: number, piped = false): Promise<WorkerProcess> {
    const pipe = piped ? pipeWriter(stdinPath(logPath)) : null;
    // BUG-0157: die unveränderliche Pane-ID dieser Generation ist das Ziel
    // aller Steuerung (kill/write/Status). Der Sessionname wird an den
    // Nachfolger vererbt — ein alter Handle darf ihn nie wieder ansteuern.
    const { paneId, pid } = await readPaneIdentity(full);
    const target = paneId !== undefined ? `%${paneId}` : full;
    // BUG-0157-Nachtrag (tmux 3.5a): Auf einem leeren Server recycled tmux
    // Pane-IDs — der Nachfolger bekam dieselbe %ID zurück. Identität einer
    // Pane ist erst ID + PID zusammen (PID lebt nur solange die Pane).
    const paneIsMine = () => isPaneMine(target, paneId, pid);
    const tailer = new FileTailer(logPath, startOffset);
    let exited = false;
    let marker: { code: number; seen: number } | null = null;
    const exitCbs = new Set<(code: number | null) => void>();
    const exitPromise = new Promise<{ code: number | null }>((resolve) => {
      exitCbs.add((code) => resolve({ code }));
    });
    const stdoutCbs = new Set<(chunk: string) => void>();
    const stdoutReplay: string[] = [];

    const finish = async (code: number | null): Promise<void> => {
      if (exited) return;
      exited = true;
      this.watched.delete(target);
      tailer.stop();
      pipe?.close();
      // Once more over everything: a password may have become known only after earlier lines.
      // The wrapper holds the command line, which can carry the prompt.
      for (const file of [logPath, `${logPath}.sh`]) await scrubFile(file).catch(() => undefined);
      for (const cb of exitCbs) cb(code);
      // Clean up the remained pane — the log file keeps the evidence.
      // BUG-0157: nur, wenn die Session noch UNSERE Pane enthält — einer
      // unter demselben Namen läuft eine Nachfolger-Generation: Der Name gehört
      // ihr jetzt, sie bleibt unbehelligt.
      await killSessionIfOurs(full, paneId, pid);
    };
    // Der Wrapper meldet das Ende der Pane als letzte Logzeile. Ein tmux-Aufruf
    // bestätigt es: eine Marke, die ein Agent nur ausgegeben hat, beendet keinen
    // lebenden Worker.
    const confirmEnd = async (seen: number): Promise<void> => {
      for (let i = 0; i < 8; i++) {
        if (await isPaneEnded(target, paneId, pid)) return finish(marker?.code ?? null);
        if (exited) return;
        await new Promise((r) => setTimeout(r, 150));
      }
      if (marker?.seen === seen) marker = null;
    };
    // Pane weg oder tot, ohne Marke (von außen beendet, tmux-Server weg): pipe-pane
    // schreibt asynchron — kurz warten, ob die Marke noch kommt.
    const paneGone = async (): Promise<void> => {
      for (let i = 0; i < 8 && marker === null; i++) await new Promise((r) => setTimeout(r, 150));
      await finish(marker?.code ?? null);
    };
    // BUG-0487: die Pane gemeinsam mit den anderen beobachten, nicht selbst alle 200 ms fragen.
    this.watched.set(target, { pid, onGone: () => void paneGone() });
    this.kickPoll();

    tailer.onLine((line) => {
      if (line.includes("__ANCIENTVOID_EXIT__")) {
        const end = EXIT_MARKER.exec(line);
        if (end) void confirmEnd((marker = { code: Number(end[1]), seen: (marker?.seen ?? 0) + 1 }).seen);
        return;
      }
      const chunk = `${line}\n`;
      if (stdoutCbs.size === 0) stdoutReplay.push(chunk);
      else for (const cb of stdoutCbs) cb(chunk);
    });
    await tailer.start();

    return {
      ...(pid !== undefined ? { pid } : {}),
      attachCmd: `tmux attach -t ${full}`,
      stdinMode: piped ? "pipe" : "tty",
      onStdout: (cb) => {
        stdoutCbs.add(cb);
        for (const chunk of stdoutReplay) cb(chunk);
        stdoutReplay.length = 0;
      },
      onStderr: (_cb) => {
        // stdout/stderr are interleaved in the pane capture
      },
      onExit: (cb) => exitCbs.add(cb),
      write: pipe ? pipe.write : (data) => void execTmux(["send-keys", "-t", target, "-l", data]),
      kill: async (signal) => {
        if (signal === "SIGKILL") {
          await killSessionIfOurs(full, paneId, pid);
          this.kickPoll();
        } else if (await paneIsMine()) {
          await execTmux(["send-key", "-t", target, "C-c"]).catch(() => undefined);
          await new Promise((r) => setTimeout(r, 100));
        }
      },
      exited: () => exitPromise,
    };
  }

  /** BUG-0487: die beobachteten Panes werden gemeinsam geprüft — ein tmux-Aufruf für alle, alle
   * zwei Sekunden. Vorher fragte jeder Worker alle 200 ms selbst, und jeder Aufruf sperrt den
   * Hub für die Dauer eines `spawn` (gemessen 1 ms bei 50 MB RSS, 210 ms bei 3 GB): mit zehn
   * übernommenen Workern stand der Start still. */
  private kickPoll(): void {
    if (this.polling || this.pollTimer !== undefined) return;
    this.pollTimer = setTimeout(() => {
      this.pollTimer = undefined;
      void this.poll();
    }, 0);
    this.pollTimer.unref();
  }

  private async poll(): Promise<void> {
    if (this.polling || this.watched.size === 0) return;
    this.polling = true;
    try {
      const states = await listPaneStates();
      for (const [target, pane] of this.watched) {
        const state = states === null ? undefined : states.get(target);
        // Weg oder tot — oder die ID gehört inzwischen einer Nachfolger-Pane (BUG-0157).
        const ended = target.startsWith("%")
          ? !state || state.dead || (state.pid !== "" && pane.pid !== undefined && state.pid !== String(pane.pid))
          : await isPaneDead(target);
        if (!ended) continue;
        this.watched.delete(target);
        pane.onGone();
      }
    } finally {
      this.polling = false;
      if (this.watched.size > 0) {
        this.pollTimer = setTimeout(() => {
          this.pollTimer = undefined;
          void this.poll();
        }, PANE_POLL_MS);
        this.pollTimer.unref();
      }
    }
  }

  async list(): Promise<WorkerInfo[]> {
    // tmux 3.5 ersetzt Steuerzeichen in -F (auch Tab) durch "_", dann bleibt eine Spalte übrig.
    const res = await execTmux([
      "list-sessions",
      "-F",
      "#{session_name}|#{pane_pid}|#{session_created}|#{@ancientvoid_owner}|#{@ancientvoid_session}|#{@ancientvoid_worker}|#{@ancientvoid_log}",
    ]).catch(() => null);
    if (!res || res.code !== 0) return [];
    return res.stdout
      .trim()
      .split("\n")
      .map((l) => l.split("|"))
      .filter(([name, , , owner]) => name?.startsWith(TMUX_PREFIX) && owner === this.owner)
      .map(([name, pid, created, , sessionId, workerId, log]) => {
        const pidNum = pid ? Number(pid) : NaN;
        const createdNum = created ? Number(created) * 1000 : NaN;
        return {
          name: name!.slice(TMUX_PREFIX.length),
          fullName: name!,
          // T17.5: empty for workers from a pre-marker hub — callers treat
          // absence as "use the fallback and say so".
          ...(sessionId ? { sessionId } : {}),
          ...(workerId ? { workerId } : {}),
          // BUG-0157: Generations-Logpfad dieser Spawn-Generation.
          ...(log ? { log } : {}),
          ...(Number.isFinite(pidNum) ? { pid: pidNum } : {}),
          ...(Number.isFinite(createdNum) ? { createdAt: createdNum } : {}),
        };
      });
  }

  async killByName(fullName: string, signal?: "SIGTERM" | "SIGKILL"): Promise<void> {
    const full = this.fullName(fullName);
    if (signal !== "SIGKILL") {
      await execTmux(["send-key", "-t", full, "C-c"]).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 100));
    }
    await execTmux(["kill-session", "-t", full]).catch(() => undefined);
  }

  async reapOrphans(keep: readonly string[]): Promise<string[]> {
    const keepSet = new Set(keep.map((k) => this.fullName(k)));
    // T17.6: marker first — a renamed session must not be reaped just
    // because its name no longer matches a recovered session.
    const keepIds = new Set(keep);
    const workers = await this.list();
    const reaped: string[] = [];
    for (const w of workers) {
      if (keepSet.has(w.fullName) || (w.sessionId !== undefined && keepIds.has(w.sessionId))) continue;
      await this.killByName(w.fullName, "SIGKILL").catch(() => undefined);
      reaped.push(w.fullName);
    }
    return reaped;
  }
}
