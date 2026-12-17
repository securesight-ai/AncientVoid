/**
 * Die Antworten von `gh pr list|view --json`. Fremde Daten: Was nicht die
 * erwartete Form hat, wirft — ein geratenes „grün“ gibt es nicht (Regel 6).
 */

/** `mergeable` aus `gh pr list|view --json`; nach jedem Push rechnet GitHub neu (dann „UNKNOWN“). */
type Mergeable = "MERGEABLE" | "CONFLICTING" | "UNKNOWN";

const MERGEABLES: Record<string, true> = { MERGEABLE: true, CONFLICTING: true, UNKNOWN: true };

export interface PullRequest {
  number: number;
  url: string;
  state: "OPEN" | "CLOSED" | "MERGED";
  headRefOid: string;
  autoMerge: boolean;
  /** ADR-0133 Nachtrag: „CONFLICTING“ heißt, der Branch passt nicht mehr konfliktfrei auf die Basis. */
  mergeable: Mergeable;
  /** EPIC-P105: der Zweig, gegen den der PR läuft — bei gestapelten der Slice davor, vor dem Merge die Basis. */
  base: string;
  checks: Check[];
}

type CheckResult = "success" | "neutral" | "pending" | "failed";
export interface Check {
  name: string;
  result: CheckResult;
  /** Seite des Laufs; daraus holt der Connector das Protokoll eines roten Checks. */
  url?: string;
}

export const PR_FIELDS = "number,url,state,headRefOid,autoMergeRequest,isCrossRepository,mergeable,baseRefName";
export const PR_VIEW_FIELDS = `${PR_FIELDS},statusCheckRollup`;

const obj = (x: unknown, what: string): Record<string, unknown> => {
  if (typeof x !== "object" || x === null || Array.isArray(x)) throw new Error(`unbekanntes gh-Format: ${what}`);
  return x as Record<string, unknown>;
};
const text = (x: unknown, what: string): string => {
  if (typeof x !== "string" || !x) throw new Error(`unbekanntes gh-Format: ${what} fehlt`);
  return x;
};

const RUN_CONCLUSIONS: Record<string, CheckResult> = {
  SUCCESS: "success",
  NEUTRAL: "neutral",
  SKIPPED: "neutral",
  FAILURE: "failed",
  CANCELLED: "failed",
  TIMED_OUT: "failed",
  ACTION_REQUIRED: "failed",
  STARTUP_FAILURE: "failed",
  STALE: "failed",
};
const CONTEXT_STATES: Record<string, CheckResult> = { SUCCESS: "success", PENDING: "pending", EXPECTED: "pending", FAILURE: "failed", ERROR: "failed" };

function parseCheck(raw: unknown): Check {
  const c = obj(raw, "statusCheckRollup[]");
  if (c.__typename === "CheckRun") {
    const name = text(c.name, "check name");
    if (c.status !== "COMPLETED") return { name, result: "pending" };
    const result = RUN_CONCLUSIONS[String(c.conclusion)];
    if (!result) throw new Error(`unbekanntes gh-Format: conclusion „${String(c.conclusion).slice(0, 40)}“`);
    return { name, result, ...(typeof c.detailsUrl === "string" ? { url: c.detailsUrl } : {}) };
  }
  if (c.__typename === "StatusContext") {
    const name = text(c.context, "status context");
    const result = CONTEXT_STATES[String(c.state)];
    if (!result) throw new Error(`unbekanntes gh-Format: state „${String(c.state).slice(0, 40)}“`);
    return { name, result };
  }
  throw new Error(`unbekanntes gh-Format: Check-Art „${String(c.__typename).slice(0, 40)}“`);
}

function parsePr(raw: unknown, withChecks: boolean): PullRequest & { fork: boolean } {
  const p = obj(raw, "pull request");
  const state = p.state;
  if (state !== "OPEN" && state !== "CLOSED" && state !== "MERGED") throw new Error(`unbekanntes gh-Format: PR-Zustand „${String(state).slice(0, 40)}“`);
  if (typeof p.number !== "number" || typeof p.isCrossRepository !== "boolean" || !("autoMergeRequest" in p)) throw new Error("unbekanntes gh-Format: PR-Felder fehlen");
  if (withChecks && !Array.isArray(p.statusCheckRollup)) throw new Error("unbekanntes gh-Format: statusCheckRollup fehlt");
  if (typeof p.mergeable !== "string" || !MERGEABLES[p.mergeable]) throw new Error(`unbekanntes gh-Format: mergeable „${String(p.mergeable).slice(0, 40)}“`);
  return {
    number: p.number,
    url: text(p.url, "url"),
    state,
    headRefOid: text(p.headRefOid, "headRefOid"),
    autoMerge: p.autoMergeRequest !== null,
    mergeable: p.mergeable as Mergeable,
    base: text(p.baseRefName, "baseRefName"),
    checks: withChecks ? (p.statusCheckRollup as unknown[]).map(parseCheck) : [],
    fork: p.isCrossRepository,
  };
}

const json = (stdout: string): unknown => {
  try {
    return JSON.parse(stdout);
  } catch {
    throw new Error("unbekanntes gh-Format: keine JSON-Antwort");
  }
};

/** PRs aus Forks mit gleichem Branch-Namen sind nie unsere. */
export function parsePrList(stdout: string): PullRequest[] {
  const list = json(stdout);
  if (!Array.isArray(list)) throw new Error("unbekanntes gh-Format: PR-Liste erwartet");
  return list.map((p) => parsePr(p, false)).filter((p) => !p.fork);
}

export const parsePrView = (stdout: string): PullRequest => parsePr(json(stdout), true);

export type CiVerdict = { state: "green" } | { state: "pending"; waiting: string[] } | { state: "red"; failed: string[] };

/** Grün heißt: jeder Pflicht-Check erfolgreich, kein anderer rot oder offen. */
export function evaluateChecks(checks: readonly Check[], required: readonly string[]): CiVerdict {
  const failed = checks.filter((c) => c.result === "failed").map((c) => c.name);
  const waiting = checks.filter((c) => c.result === "pending").map((c) => c.name);
  for (const name of required) {
    const own = checks.filter((c) => c.name === name);
    if (own.length === 0) waiting.push(name);
    else if (own.every((c) => c.result === "neutral")) failed.push(`${name} (übersprungen)`);
  }
  if (failed.length > 0) return { state: "red", failed };
  // Ohne Pflicht-Check wäre „grün“ eine leere Menge.
  if (required.length === 0) return { state: "red", failed: ["kein Pflicht-Check konfiguriert"] };
  if (waiting.length > 0) return { state: "pending", waiting };
  return { state: "green" };
}
