import { spawnArgv } from "@ancientvoid/contracts";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { promisify } from "node:util";
import type { GlabRunner } from "../application/gitlab-client.ts";
import { ForgeReadError, pullRequestError, type PullRequestError } from "../application/pull-requests.ts";
import type { BranchPrReader, PrCandidate } from "../application/ports.ts";

/**
 * EPIC-P123 T123.3 / ADR-0163: GitHub-Leser über `gh pr list` — nur lesen, reine argv-Übergabe mit Zeitlimit
 * (BUG-0013-Lektion: nie interpolieren, nie Shell). Das Token kommt aus `forge.github.tokenFile` (erste Zeile)
 * als `GH_TOKEN`; fehlt die Datei, gilt das angemeldete `gh` des Betriebsnutzers — derselbe Weg wie `glab`.
 */

const execFileAsync = promisify(execFile);
const TIMEOUT_MS = 15_000;
const TITLE_MAX_CHARS = 200;
const GH_JSON_FIELDS = "number,title,state,updatedAt,mergedAt,statusCheckRollup";
const CI_RED: Record<string, true> = { FAILURE: true, TIMED_OUT: true, CANCELLED: true, ACTION_REQUIRED: true, STARTUP_FAILURE: true, ERROR: true, STALE: true };
const CI_GREEN: Record<string, true> = { SUCCESS: true, SKIPPED: true, NEUTRAL: true };

/** Produktions-Runner: `gh <argv>` mit Umgebung; Fehlschläge tragen sofort ihre Klasse. */
export function createGhRunner(command: string, env: () => Record<string, string> = () => ({})): GlabRunner {
  return async (argv, opts) => {
    try {
      const start = spawnArgv(command, argv);
      const { stdout, stderr } = await execFileAsync(start.file, start.args, {
        timeout: opts?.timeoutMs ?? TIMEOUT_MS,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, ...env() },
        ...(start.shell ? { shell: true } : {}),
      });
      return { stdout, stderr };
    } catch (err) {
      const e = err as { code?: string | number; stdout?: string; stderr?: string; killed?: boolean; message?: string };
      throw new ForgeReadError(classifyGh(err, e.stderr ?? e.message ?? "", e.code), `gh fehlgeschlagen: ${(e.stderr ?? e.message ?? "").trim().slice(0, 300)}`);
    }
  };
}

/** Runner aus der Config — ein konfiguriertes, unlesbares Token failt laut beim Boot (ADR-0056 §6). */
export function ghRunnerFromConfig(args: { command?: string | undefined; tokenFile?: string | undefined }): GlabRunner {
  let token: string | null = null;
  if (args.tokenFile) {
    const path = resolve(args.tokenFile.replace(/^~(?=\/)/, homedir()));
    try {
      token = readFileSync(path, "utf8").split("\n")[0]?.trim() || null;
    } catch (err) {
      throw new Error(`forge.github.tokenFile nicht lesbar (${path}): ${err instanceof Error ? err.message : String(err)}`, { cause: err });
    }
  }
  return createGhRunner(args.command ?? "gh", () => (token ? { GH_TOKEN: token } : {}));
}

/** Klasse eines gh-Fehlers — sichtbar, nie still (ADR-0163). */
export function classifyGh(err: unknown, stderr: string, code: string | number | null | undefined): PullRequestError {
  const text = stderr.toLowerCase();
  if (err instanceof Error && "killed" in err && err.killed === true) return "timeout";
  if (code === "ENOENT") return "no-credentials";
  if (/\b401\b|\b403\b|unauthorized|bad credentials|not logged in|auth login|forbidden/.test(text) || code === 4) return "no-credentials";
  if (/\b429\b|rate limit|too many requests|abuse detection/.test(text)) return "rate-limited";
  if (/connection refused|dial tcp|no such host|network is unreachable|i\/o timeout|tls handshake|could not resolve/.test(text) || code === "ENOTFOUND" || code === "ECONNREFUSED" || code === "ETIMEDOUT" || code === "ECONNRESET")
    return "offline";
  return "failed";
}

/** CI aus `statusCheckRollup`: ein roter Check schlägt einen laufenden, ohne Checks bleibt die Lage offen. */
export function mapGhChecks(rollup: unknown): PrCandidate["ci"] {
  const checks = Array.isArray(rollup) ? rollup : [];
  let running = false;
  let passed = false;
  for (const check of checks) {
    // CheckRun nennt `conclusion` (leer, solange er läuft) und `status`, StatusContext nur `state`.
    const { conclusion, status, state } = (check ?? {}) as { status?: unknown; conclusion?: unknown; state?: unknown };
    const verdict = [conclusion, status, state].find((value): value is string => typeof value === "string" && value !== "") ?? "";
    if (verdict in CI_RED) return "red";
    if (verdict in CI_GREEN) passed = true;
    else running = true;
  }
  return running ? "pending" : passed ? "green" : null;
}

function mapGhPr(raw: { number?: unknown; title?: unknown; state?: unknown; updatedAt?: unknown; mergedAt?: unknown; statusCheckRollup?: unknown }): PrCandidate | null {
  const number = raw.number;
  if (typeof number !== "number" || !Number.isInteger(number)) return null;
  const state = typeof raw.state === "string" ? raw.state : "";
  return {
    number,
    title: (typeof raw.title === "string" ? raw.title : "").slice(0, TITLE_MAX_CHARS),
    open: state === "OPEN",
    merged: state === "MERGED" || (raw.mergedAt !== null && raw.mergedAt !== undefined),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
    ci: mapGhChecks(raw.statusCheckRollup),
  };
}

/** Der Leser: `gh pr list` am Kopfzweig, alle Zustände, jüngste 20 — mehr PRs an einem Zweig gibt es nicht zu lesen. */
export function githubPrReader(run: GlabRunner): BranchPrReader {
  return {
    read: async ({ projectPath, branch }) => {
      const stdout = await run(["pr", "list", "--repo", projectPath, "--head", branch, "--state", "all", "--limit", "20", "--json", GH_JSON_FIELDS]).then(
        (res) => res.stdout,
        (err: unknown) => {
          throw new ForgeReadError(pullRequestError(err), err instanceof Error ? err.message : String(err));
        },
      );
      let rows: unknown;
      try {
        rows = JSON.parse(stdout);
      } catch {
        throw new ForgeReadError("failed", `gh-Antwort war kein JSON (Anfang: ${stdout.slice(0, 120)})`);
      }
      if (!Array.isArray(rows)) throw new ForgeReadError("failed", "gh-Antwort war keine Liste");
      return rows.map(mapGhPr).filter((row): row is PrCandidate => row !== null);
    },
  };
}
