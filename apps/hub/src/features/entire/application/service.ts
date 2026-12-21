import { resolve } from "node:path";
import { ZodError } from "zod";
import {
  ENTIRE_CHECKPOINT_ID,
  ENTIRE_MAX_TIMELINE,
  ENTIRE_MAX_TRAILS,
  type EntireCheckpoint,
  type EntireLink,
  type EntireResult,
  type EntireTimeline,
  type EntireTrail,
  type EntireTrails,
  type EntireUnavailable,
  type EntireUnavailableReason,
} from "@ancientvoid/contracts";
import type { EntireIo } from "./ports.ts";
import { parseCheckpoint, parseTimeline, parseTrailChanges, parseTrailList, parseTrailNumber, type TrailHead } from "./parse.ts";

/**
 * ADR-0132: die Entire-CLI. Die Anzeige liest nur (`trail list|show|timeline`,
 * `checkpoint explain`). Schreiben (`trail create|link`) kann allein
 * `linkBranch`, für Dark-Läufe. Alle Aufrufe nennen Repo bzw. Projekt
 * ausdrücklich. Die CLI läuft in einem eigenen leeren Git-Ordner des Hubs,
 * nie im Projekt — sie schreibt dort nichts und liest keine Projekt-Config.
 * EPIC-P112 T112.42: Prozess-/Datei-I/O hinter EntireIo (kein node:fs/child_process hier).
 */
export interface EntireDeps {
  /** Leerer Git-Ordner des Hubs als Arbeitsverzeichnis der CLI. */
  root: string;
  /** Vorgabe `entire` (aus `PATH`). */
  command?: string;
  timeoutMs?: number;
  /** Zeitlimit der schreibenden Aufrufe (mehrere Serveranfragen je Befehl). */
  writeTimeoutMs?: number;
  /** Zeitbudget für alle Detail-Abfragen eines Trail-Berichts. */
  budgetMs?: number;
  now?: () => number;
  log?: (line: string) => void;
  /** Datei-/Prozess-I/O dieser Instanz — infrastructure liefert `createNodeEntireIo()`. */
  io: EntireIo;
  /** Prozessumgebung der CLI-Aufrufe; gebunden in composition. */
  env: NodeJS.ProcessEnv;
}

export interface EntireRepo {
  owner: string;
  name: string;
}

const OK_TTL_MS = 60_000;
const FAIL_TTL_MS = 30_000;
const DEDUPE_TRAILS = 100;
const CACHE_MAX = 200;
const PARALLEL = 5;
const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,200}$/;
const ORIGIN = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/;

const NOT_CONNECTED = "Entire nicht verbunden";
const unavailable = (reason: EntireUnavailableReason, message: string): EntireUnavailable => ({ ok: false, reason, message });

/** `origin` auf github.com → Repo; alles andere ist nicht verknüpft. */
export function parseEntireOrigin(url: string): EntireRepo | null {
  const hit = ORIGIN.exec(url.trim());
  return hit && !/^\.+$/.test(hit[2]!) ? { owner: hit[1]!, name: hit[2]! } : null;
}

type Raw = { ok: true; value: unknown } | EntireUnavailable;

export class EntireService {
  private readonly deps: EntireDeps;
  private readonly io: EntireIo;
  private readonly cache = new Map<string, { until: number; result: Promise<Raw> }>();
  private readonly linking = new Map<string, Promise<EntireResult<EntireLink>>>();

  constructor(deps: EntireDeps) {
    this.deps = deps;
    this.io = deps.io;
  }

  async trails(projectRoot: string): Promise<EntireResult<EntireTrails>> {
    const repo = await this.repoOf(projectRoot);
    if ("ok" in repo) return repo;
    const project = `gh/${repo.owner}`;
    const full = `${project}/${repo.name}`;
    const listed = await this.read(["trail", "list", "--project", project, "--repo", full, "--limit", String(ENTIRE_MAX_TRAILS), "--json"]);
    if (!listed.ok) return listed;
    const page = this.parsed(() => parseTrailList(listed.value));
    if ("ok" in page) return page;
    // Die Liste nennt keine Branches; die liefert erst `trail show` je Trail.
    const deadline = this.now() + (this.deps.budgetMs ?? 20_000);
    const detail = async (head: TrailHead): Promise<EntireTrail> => {
      const left = deadline - this.now();
      if (left <= 0) return { ...head, changes: [], incomplete: "Zeitbudget erschöpft" };
      const shown = await this.read(["trail", "show", String(head.number), "--project", project, "--json"], left);
      if (!shown.ok) return { ...head, changes: [], incomplete: shown.message };
      const changes = this.parsed(() => parseTrailChanges(shown.value, repo.name));
      return Array.isArray(changes) ? { ...head, changes } : { ...head, changes: [], incomplete: changes.message };
    };
    const trails: EntireTrail[] = [];
    const heads = page.trails.slice(0, ENTIRE_MAX_TRAILS);
    for (let i = 0; i < heads.length; i += PARALLEL) trails.push(...(await Promise.all(heads.slice(i, i + PARALLEL).map(detail))));
    return { ok: true, repo: full, trails, truncated: page.truncated, fetchedAt: this.iso() };
  }

  async timeline(projectRoot: string, trail: number, branch: string): Promise<EntireResult<EntireTimeline>> {
    if (!Number.isSafeInteger(trail) || trail <= 0 || !BRANCH.test(branch) || branch.includes("..")) throw new RangeError("trail oder branch ungültig");
    const repo = await this.repoOf(projectRoot);
    if ("ok" in repo) return repo;
    const project = `gh/${repo.owner}`;
    const out = await this.read(["trail", "timeline", String(trail), "--project", project, "--repo", `${project}/${repo.name}`, "--branch", branch, "--limit", String(ENTIRE_MAX_TIMELINE), "--json"]);
    if (!out.ok) return out;
    const page = this.parsed(() => parseTimeline(out.value, ENTIRE_MAX_TIMELINE));
    return "ok" in page ? page : { ok: true, ...page, fetchedAt: this.iso() };
  }

  async checkpoint(projectRoot: string, id: string): Promise<EntireResult<EntireCheckpoint>> {
    if (!ENTIRE_CHECKPOINT_ID.test(id)) throw new RangeError("keine Checkpoint-ID");
    const repo = await this.repoOf(projectRoot);
    if ("ok" in repo) return repo;
    // Mit `--repo` liest die CLI über die Entire-API und schreibt nichts ins Repo.
    const out = await this.read(["checkpoint", "explain", id, "--repo", `gh/${repo.owner}/${repo.name}`, "--json"]);
    if (!out.ok) return out;
    const parsed = this.parsed(() => parseCheckpoint(out.value));
    return "ok" in parsed ? parsed : { ok: true, ...parsed, fetchedAt: this.iso() };
  }

  /**
   * Den veröffentlichten Branch als Trail sichtbar machen. Wiederholbar: vor
   * jedem Schreiben wird nach einem offenen Trail gleichen Titels gesehen; ist
   * das nicht sicher lesbar, wird nichts geschrieben (kein zweiter Trail).
   */
  linkBranch(projectRoot: string, input: { branch: string; base: string; title: string; body: string }): Promise<EntireResult<EntireLink>> {
    for (const ref of [input.branch, input.base]) {
      if (!BRANCH.test(ref) || ref.includes("..")) return Promise.reject(new RangeError("Branch ungültig"));
    }
    const key = `${projectRoot}\u0000${input.branch}`;
    const running = this.linking.get(key) ?? this.link(projectRoot, input).finally(() => this.linking.delete(key));
    this.linking.set(key, running);
    return running;
  }

  private async link(projectRoot: string, input: { branch: string; base: string; title: string; body: string }): Promise<EntireResult<EntireLink>> {
    const repo = await this.repoOf(projectRoot);
    if ("ok" in repo) return repo;
    const project = `gh/${repo.owner}`;
    const target = ["--project", project, "--repo", `${project}/${repo.name}`];
    // Ohne Cache: nach einem Abbruch zählt der Stand von jetzt.
    const listed = await this.run(["trail", "list", ...target, "--status", "open", "--limit", String(DEDUPE_TRAILS), "--json"]);
    if (!listed.ok) return listed;
    const page = this.parsed(() => parseTrailList(listed.value));
    if ("ok" in page) return page;
    const same = page.trails.filter((t) => t.title === input.title);
    for (const trail of same) {
      const shown = await this.run(["trail", "show", String(trail.number), "--project", project, "--json"]);
      if (!shown.ok) return shown;
      const changes = this.parsed(() => parseTrailChanges(shown.value, repo.name));
      if (!Array.isArray(changes)) return changes;
      if (changes.some((c) => c.branch === input.branch)) return { ok: true, number: trail.number, action: "existing" };
    }
    // Werte als `--name=wert`: nichts davon wird je als Schalter gelesen.
    const branch = [`--branch=${input.branch}`, `--base=${input.base}`, "--json"];
    const open = same[0];
    const written = await this.run(
      open ? ["trail", "link", String(open.number), ...target, ...branch] : ["trail", "create", ...target, `--title=${input.title}`, `--body=${input.body}`, ...branch],
      this.deps.writeTimeoutMs ?? 60_000,
    );
    this.cache.clear();
    if (!written.ok) return written;
    if (open) return { ok: true, number: open.number, action: "linked" };
    const number = this.parsed(() => parseTrailNumber(written.value));
    return typeof number === "number" ? { ok: true, number, action: "created" } : number;
  }

  private async repoOf(projectRoot: string): Promise<EntireRepo | EntireUnavailable> {
    const url = await this.io
      .execFile("git", ["-C", projectRoot, "remote", "get-url", "origin"], { timeout: 5_000 })
      .then((r) => r.stdout)
      .catch(() => "");
    return parseEntireOrigin(url) ?? unavailable("not_linked", `${NOT_CONNECTED}: das Projekt hat kein GitHub-Remote „origin“.`);
  }

  private parsed<T>(parse: () => T): T | EntireUnavailable {
    try {
      return parse();
    } catch (err) {
      const where = err instanceof ZodError ? (err.issues[0]?.path.join(".") ?? "") : "";
      this.deps.log?.(`entire: unbekanntes Format ${where}`);
      return unavailable("format", `Entire antwortet in unbekanntem Format${where ? ` (Feld ${where})` : ""}.`);
    }
  }

  /** Ein Aufruf mit Cache; gleichzeitige Fragen teilen sich ihn. */
  private read(args: string[], budgetMs?: number): Promise<Raw> {
    const key = args.join("\u0000");
    const hit = this.cache.get(key);
    if (hit && hit.until > this.now()) return hit.result;
    const entry = { until: Number.POSITIVE_INFINITY, result: undefined as unknown as Promise<Raw> };
    const timeout = Math.max(1, Math.min(this.deps.timeoutMs ?? 10_000, budgetMs ?? Number.POSITIVE_INFINITY));
    entry.result = this.run(args, timeout).then((raw) => {
      entry.until = this.now() + (raw.ok ? OK_TTL_MS : FAIL_TTL_MS);
      return raw;
    });
    this.cache.delete(key);
    this.cache.set(key, entry);
    if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
    return entry.result;
  }

  private async run(args: string[], timeout = this.deps.timeoutMs ?? 10_000): Promise<Raw> {
    let stdout: string;
    try {
      const cwd = await this.workdir();
      const out = await this.io.execFile(this.deps.command ?? "entire", args, {
        cwd,
        timeout,
        killSignal: "SIGKILL",
        maxBuffer: 4 * 1024 * 1024,
        env: { ...this.deps.env, NO_COLOR: "1", GIT_TERMINAL_PROMPT: "0" },
      });
      stdout = out.stdout;
    } catch (err) {
      return this.failed(err as NodeJS.ErrnoException & { killed?: boolean; stderr?: string }, timeout);
    }
    try {
      return { ok: true, value: JSON.parse(stdout) };
    } catch {
      this.deps.log?.("entire: Ausgabe ist kein JSON");
      return unavailable("format", "Entire antwortet in unbekanntem Format (kein JSON).");
    }
  }

  private failed(err: NodeJS.ErrnoException & { killed?: boolean; stderr?: string }, timeoutMs: number): EntireUnavailable {
    if (err.code === "ENOENT") return unavailable("cli_missing", `${NOT_CONNECTED}: die Entire-CLI ist nicht installiert.`);
    if (err.killed) return unavailable("timeout", `${NOT_CONNECTED}: keine Antwort nach ${Math.ceil(timeoutMs / 1_000)} s.`);
    const line = (err.stderr ?? "").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("Using context"))[0] ?? err.message.split("\n")[0]!;
    if (/not logged in/i.test(err.stderr ?? "")) return unavailable("not_logged_in", `${NOT_CONNECTED}: nicht angemeldet („entire login“).`);
    if (/repository not found/i.test(line)) return unavailable("not_linked", `${NOT_CONNECTED}: Entire kennt dieses Repo nicht.`);
    if (/not found|is not available/i.test(line)) return unavailable("not_found", "Bei Entire nicht gefunden (vielleicht noch nicht übertragen).");
    this.deps.log?.(`entire: ${line.slice(0, 200)}`);
    return unavailable("error", `${NOT_CONNECTED}: ${line.slice(0, 200)}`);
  }

  /** Die CLI verweigert die Arbeit außerhalb eines eigenen Git-Ordners. */
  private async workdir(): Promise<string> {
    const dir = resolve(this.deps.root);
    if (!this.io.existsSync(resolve(dir, ".git"))) {
      this.io.mkdirSync(dir, { recursive: true, mode: 0o700 });
      await this.io.execFile("git", ["init", "-q", dir], { timeout: 5_000 });
    }
    return dir;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }
}
