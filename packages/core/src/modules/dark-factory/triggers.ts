import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import type { AutomationEvent } from "@ancientvoid/contracts";
import type { DarkFactoryConfig } from "../../platform/index.ts";
import type { DarkSettings } from "./settings.ts";

/**
 * EPIC-P91 T91.4: die Auslöser „Bug angelegt“ und „Pflicht-Check rot auf main“.
 * Der Hub fragt selbst nach (nur lesend: `git fetch`, `gh api`). Der erste Blick
 * ist die Ausgangslage — Altbestand löst nichts aus. Jedes Ereignis feuert
 * höchstens einmal; solange im Projekt ein Dark-Lauf offen ist, wartet es.
 */
export interface DarkEvent {
  /** Dedupe-Schlüssel, zugleich das Ziel des Laufs (`BUG-0123`, `CI-abc1234`). */
  target: string;
  /** Auftragstext; er geht als Datenblock in den Prompt. */
  goal: string;
}

export interface DarkSubscription {
  id: string;
  generation: number;
  event: AutomationEvent;
  project: string;
}

export interface DarkTriggerDeps {
  /** Ordner des Merkzettels (`<dataDir>/dark`). */
  root: string;
  subscriptions(): DarkSubscription[];
  settings(): DarkSettings;
  allowsProject(project: string): boolean;
  busy(project: string): boolean;
  fire(automationId: string, event: DarkEvent): Promise<void>;
  /** Befehl im Projekt, wirft bei Exit ≠ 0. */
  run?: (argv: string[], cwd: string) => Promise<string>;
  log?: (line: string) => void;
}

const exec = promisify(execFile);
const defaultRun = async (argv: string[], cwd: string): Promise<string> =>
  (await exec(argv[0]!, argv.slice(1), { cwd, timeout: 60_000, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", GH_PAGER: "cat" } })).stdout;

const BUG_FILE = /^bugs\/bug-(\d{1,6})-[A-Za-z0-9._-]+\.md$/;
const RED: Record<string, true> = { failure: true, timed_out: true, cancelled: true, action_required: true, startup_failure: true };
const CI_KEYS_KEPT = 200;

/** Ein Kandidat; `fires` entscheidet erst für neue Ereignisse (spart `git show` für Altbestand). */
interface Candidate {
  event: DarkEvent;
  fires: () => Promise<boolean>;
}

export class DarkTriggers {
  private readonly deps: DarkTriggerDeps;
  private readonly failures = new Map<string, string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private stopped = true;

  constructor(deps: DarkTriggerDeps) {
    this.deps = deps;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    const loop = () => {
      void this.poll()
        .catch((err: unknown) => this.deps.log?.(`Auslöser gescheitert: ${String(err)}`))
        .finally(() => {
          if (this.stopped) return;
          const settings = this.deps.settings();
          this.timer = setTimeout(loop, (settings.ok ? settings.config.triggerPollSeconds : 60) * 1_000);
          this.timer.unref?.();
        });
    };
    loop();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Letzter Fehler je Automation — sichtbar statt still (Regel 6). */
  errors(): Record<string, string> {
    return Object.fromEntries(this.failures);
  }

  /** Ein Durchgang; gleichzeitige Aufrufe teilen sich ihn. */
  poll(): Promise<void> {
    this.running ??= this.pollAll().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async pollAll(): Promise<void> {
    for (const sub of this.deps.subscriptions()) {
      try {
        await this.pollOne(sub);
        this.failures.delete(sub.id);
      } catch (err) {
        const message = (err instanceof Error ? err.message : String(err)).split("\n")[0]!.slice(0, 200);
        if (this.failures.get(sub.id) !== message) this.deps.log?.(`Auslöser ${sub.id} (${sub.event}): ${message}`);
        this.failures.set(sub.id, message);
      }
    }
  }

  private async pollOne(sub: DarkSubscription): Promise<void> {
    const settings = this.deps.settings();
    if (!settings.ok) throw new Error(settings.reason);
    // In fremden Ordnern führt der Auslöser keinen Befehl aus.
    if (!this.deps.allowsProject(sub.project)) throw new Error("Projekt steht nicht in darkFactory.projects");
    const candidates = sub.event === "bug_created" ? await this.bugs(sub.project, settings.config) : await this.redChecks(sub.project, settings.config);
    const key = `${sub.id}:${sub.generation}`;
    const known = this.read()[key];
    if (!known) {
      this.remember(key, candidates.map((c) => c.event.target), sub.event);
      return;
    }
    const seen = new Set(known);
    for (const candidate of candidates) {
      if (seen.has(candidate.event.target)) continue;
      if (await candidate.fires()) {
        if (this.deps.busy(sub.project)) return;
        // Der Claim der Automation dedupliziert: ein Absturz hier feuert nicht doppelt.
        await this.deps.fire(sub.id, candidate.event);
      }
      seen.add(candidate.event.target);
      this.remember(key, [...seen], sub.event);
    }
  }

  private async bugs(project: string, config: DarkFactoryConfig): Promise<Candidate[]> {
    const run = this.deps.run ?? defaultRun;
    await run(["git", "fetch", "--no-tags", "origin", config.baseBranch], project);
    const ref = `refs/remotes/origin/${config.baseBranch}`;
    const listed = await run(["git", "ls-tree", "--name-only", ref, "--", "bugs/"], project);
    return listed.split("\n").flatMap((path) => {
      const hit = BUG_FILE.exec(path);
      if (!hit) return [];
      const target = `BUG-${hit[1]}`;
      return [{
        event: { target, goal: `Bug ${target} beheben (Beschreibung: ${path}).` },
        fires: async () => {
          const head = /^---\n([\s\S]*?)\n---/.exec(await run(["git", "show", `${ref}:${path}`], project))?.[1] ?? "";
          const status = /^status:\s*"?([A-Za-z-]+)"?\s*$/m.exec(head)?.[1];
          if (!status) this.deps.log?.(`Auslöser: ${path} ohne lesbaren Status — kein Lauf`);
          return status === "open";
        },
      }];
    });
  }

  private async redChecks(project: string, config: DarkFactoryConfig): Promise<Candidate[]> {
    const run = this.deps.run ?? defaultRun;
    const out = await run(["gh", "api", `repos/{owner}/{repo}/commits/${encodeURIComponent(config.baseBranch)}/check-runs?per_page=100`], project);
    const runs = (JSON.parse(out) as { check_runs?: unknown }).check_runs;
    if (!Array.isArray(runs)) throw new Error("gh api check-runs: unbekanntes Format (check_runs fehlt)");
    const red = new Map<string, string[]>();
    for (const check of runs as Array<Record<string, unknown>>) {
      const { name, status, conclusion, head_sha: sha } = check ?? {};
      if (typeof name !== "string" || typeof status !== "string" || typeof sha !== "string" || !/^[0-9a-f]{40}$/.test(sha)) throw new Error("gh api check-runs: unbekanntes Format (Check ohne name/status/head_sha)");
      if (!config.requiredChecks.includes(name) || status !== "completed" || typeof conclusion !== "string" || !RED[conclusion]) continue;
      red.set(sha, [...(red.get(sha) ?? []), name]);
    }
    return [...red].map(([sha, names]) => ({
      event: { target: `CI-${sha.slice(0, 7)}`, goal: `Pflicht-Check ${names.join(", ").slice(0, 200)} ist auf ${config.baseBranch} rot (Commit ${sha}). Ursache finden und beheben.` },
      fires: async () => true,
    }));
  }

  private get path(): string {
    return resolve(this.deps.root, "triggers.json");
  }

  /** Ein unlesbarer Merkzettel wirft: lieber kein Lauf als alle Alt-Ereignisse noch einmal. */
  private read(): Record<string, string[]> {
    if (!existsSync(this.path)) return {};
    return JSON.parse(readFileSync(this.path, "utf8")) as Record<string, string[]>;
  }

  private remember(key: string, targets: string[], event: AutomationEvent): void {
    mkdirSync(this.deps.root, { recursive: true, mode: 0o700 });
    const next = { ...this.read(), [key]: event === "verify_red_main" ? targets.slice(-CI_KEYS_KEPT) : targets };
    writeFileSync(`${this.path}.tmp`, JSON.stringify(next), { mode: 0o600, flush: true });
    renameSync(`${this.path}.tmp`, this.path);
  }
}
