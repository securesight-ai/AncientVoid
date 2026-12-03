#!/usr/bin/env node
/**
 * EPIC-P101 T101.9 — Genehmigungsweg für shared-Ausnahmen (Epic §3.2).
 *
 * 1) Jeder Eintrag in .shared-allowlist.json verweist auf ein ADR mit
 *    Status akzeptiert/angenommen/Accepted.
 * 2) Commits mit Agenten-Trailer, die die Allowlist-Einträge ändern oder eine
 *    Datei unter apps/<app>/src/shared/ neu anlegen, sind rot.
 *
 * Die Datei darf leer sein (entries: []): die vier E1/E2-Ausnahmen kommen
 * erst nach ADR-0146-Akzeptanz per Code-Owner-PR hinein (Stufe 3). Bis dahin
 * nutzen dependency-cruiser/eslint den fest verdrahteten Fallback.
 *
 * Aufruf:
 *   node scripts/check-shared-allowlist.mjs [--ref origin/main] [--json]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const ALLOWLIST_REL = ".shared-allowlist.json";
const DEFAULT_REF = "origin/main";
const ADR_DIR = "docs/adr";

/** Trailer / Footer that mark a commit as agent-authored (Epic §3.2). */
export const AGENT_TRAILER_RE =
  /^(?:Co-Authored-By|Co-authored-by|Signed-off-by)\s*:\s*.*(?:Claude|Anthropic|Cursor|Composer|GPT-|OpenAI|Copilot|Devin|Aider|noreply@cursor\.com|noreply@anthropic\.com)/im;

const ACCEPTED_STATUS_RE =
  /\*\*Status:\*\*\s*(akzeptiert|angenommen|Accepted)\b/i;
const STATUS_LINE_RE = /(?:\*\*)?Status(?:\*\*)?:\s*([^\n]+)/i;

/**
 * @param {string} text
 * @returns {boolean}
 */
export function hasAgentTrailer(text) {
  return AGENT_TRAILER_RE.test(text);
}

/**
 * Normalize ADR id: "0146" | "ADR-0146" | "docs/adr/0146-foo.md" → "0146"
 * @param {string} raw
 * @returns {string | null}
 */
export function normalizeAdrId(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const m = raw.trim().match(/(?:ADR-?)?(\d{3,4})\b/i);
  return m ? m[1].padStart(4, "0") : null;
}

/**
 * @param {string} headerText first lines of an ADR markdown file
 * @returns {{ accepted: boolean, statusText: string }}
 */
export function parseAdrStatus(headerText) {
  const accepted = ACCEPTED_STATUS_RE.test(headerText);
  const m = headerText.match(STATUS_LINE_RE);
  return { accepted, statusText: m ? m[1].trim() : "" };
}

/**
 * @param {unknown} raw
 * @returns {{ path: string, adr: string, apps?: string[], note?: string }[]}
 */
export function parseAllowlist(raw) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (parsed == null) return [];
  const list = Array.isArray(parsed) ? parsed : (parsed.entries ?? parsed.paths ?? []);
  if (!Array.isArray(list)) {
    throw new Error(".shared-allowlist.json: entries must be an array");
  }
  /** @type {{ path: string, adr: string, apps?: string[], note?: string }[]} */
  const out = [];
  for (const entry of list) {
    if (typeof entry === "string") {
      throw new Error(
        `.shared-allowlist.json: string entry "${entry}" needs { path, adr } (ADR required)`,
      );
    }
    if (!entry || typeof entry !== "object") {
      throw new Error(".shared-allowlist.json: invalid entry");
    }
    const pathRaw = typeof entry.path === "string" ? entry.path : "";
    const path = pathRaw.replace(/^shared\//, "").replace(/\/$/, "");
    const adr = typeof entry.adr === "string" ? entry.adr : "";
    if (!path) throw new Error(".shared-allowlist.json: entry missing path");
    if (!adr) {
      throw new Error(`.shared-allowlist.json: entry "${path}" missing adr`);
    }
    out.push({
      path,
      adr,
      ...(Array.isArray(entry.apps) ? { apps: entry.apps.map(String) } : {}),
      ...(typeof entry.note === "string" ? { note: entry.note } : {}),
    });
  }
  return out;
}

/**
 * Stable fingerprint of allowlist entries (order-independent).
 * @param {{ path: string, adr: string }[]} entries
 */
export function entriesFingerprint(entries) {
  return JSON.stringify(
    [...entries]
      .map((e) => ({ path: e.path, adr: normalizeAdrId(e.adr) ?? e.adr }))
      .sort((a, b) => a.path.localeCompare(b.path) || a.adr.localeCompare(b.adr)),
  );
}

/**
 * Find docs/adr/NNNN-*.md for an id.
 * @param {string} root
 * @param {string} adrId
 * @returns {string | null} absolute path
 */
export function findAdrFile(root, adrId) {
  const dir = join(root, ADR_DIR);
  if (!existsSync(dir)) return null;
  const prefix = `${adrId}-`;
  const hits = readdirSync(dir).filter(
    (n) => n.startsWith(prefix) && n.endsWith(".md"),
  );
  if (hits.length === 0) return null;
  hits.sort();
  return join(dir, hits[0]);
}

/**
 * @param {string} root
 * @param {{ path: string, adr: string }[]} entries
 * @returns {string[]}
 */
export function validateEntriesAgainstAdrs(root, entries) {
  /** @type {string[]} */
  const problems = [];
  for (const entry of entries) {
    const id = normalizeAdrId(entry.adr);
    if (!id) {
      problems.push(`entry "${entry.path}": invalid adr "${entry.adr}"`);
      continue;
    }
    const file = findAdrFile(root, id);
    if (!file) {
      problems.push(`entry "${entry.path}": ADR-${id} file missing under ${ADR_DIR}/`);
      continue;
    }
    const text = readFileSync(file, "utf8").slice(0, 4000);
    const { accepted, statusText } = parseAdrStatus(text);
    if (!accepted) {
      problems.push(
        `entry "${entry.path}": ADR-${id} status is not accepted (${statusText || "missing"})`,
      );
    }
  }
  return problems;
}

/**
 * @param {string} root
 * @returns {{ path: string, adr: string }[]}
 */
export function loadAllowlist(root) {
  const file = join(root, ALLOWLIST_REL);
  if (!existsSync(file)) return [];
  return parseAllowlist(readFileSync(file, "utf8"));
}

/**
 * @param {string} root
 * @param {string[]} args
 * @returns {string}
 */
function git(root, args) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/**
 * @param {string} root
 * @param {string} ref
 * @returns {string | null} merge-base sha or null if ref missing
 */
export function resolveMergeBase(root, ref = DEFAULT_REF) {
  try {
    return git(root, ["merge-base", "HEAD", ref]);
  } catch {
    return null;
  }
}

/**
 * Shared path under apps/<app>/src/shared/… (posix).
 * @param {string} path
 */
export function isSharedSourcePath(path) {
  return /^apps\/[^/]+\/src\/shared\//.test(path);
}

/**
 * Inspect commits since base for agent-trailer + protected path changes.
 * @param {object} opts
 * @param {string} opts.root
 * @param {string} opts.base merge-base sha
 * @param {string} [opts.head=HEAD]
 * @returns {string[]}
 */
export function findAgentProtectedPathViolations({ root, base, head = "HEAD" }) {
  /** @type {string[]} */
  const problems = [];
  let log;
  try {
    log = git(root, [
      "log",
      "--no-merges",
      "--format=COMMIT %H%n%B%n--ENDMSG--",
      "--name-status",
      `${base}..${head}`,
    ]);
  } catch {
    return problems;
  }
  if (!log) return problems;

  const chunks = log.split(/^COMMIT /m).filter(Boolean);
  for (const chunk of chunks) {
    const end = chunk.indexOf("--ENDMSG--");
    if (end < 0) continue;
    const headerAndMsg = chunk.slice(0, end);
    const nl = headerAndMsg.indexOf("\n");
    const sha = (nl < 0 ? headerAndMsg : headerAndMsg.slice(0, nl)).trim();
    const message = nl < 0 ? "" : headerAndMsg.slice(nl + 1);
    const nameStatus = chunk.slice(end + "--ENDMSG--".length).trim();
    if (!hasAgentTrailer(message)) continue;

    /** @type {string[]} */
    const files = [];
    for (const line of nameStatus.split("\n")) {
      const t = line.trim();
      if (!t) continue;
      // name-status: M\tpath | A\tpath | R100\told\tnew
      const parts = t.split("\t");
      if (parts.length < 2) continue;
      const status = parts[0];
      const path = parts.length >= 3 ? parts[parts.length - 1] : parts[1];
      files.push(`${status}\t${path}`);
    }

    let allowlistTouched = false;
    /** @type {string[]} */
    const newShared = [];
    for (const row of files) {
      const [status, path] = row.split("\t");
      if (path === ALLOWLIST_REL) allowlistTouched = true;
      if (isSharedSourcePath(path) && /^A/.test(status)) newShared.push(path);
    }

    if (allowlistTouched) {
      const emptyJson = JSON.stringify({ entries: [] });
      /** @param {string} revPath */
      const showOrEmpty = (revPath) => {
        try {
          return git(root, ["show", revPath]);
        } catch {
          return emptyJson;
        }
      };
      let prevFp;
      let nextFp;
      try {
        prevFp = entriesFingerprint(parseAllowlist(showOrEmpty(`${sha}^:${ALLOWLIST_REL}`)));
        nextFp = entriesFingerprint(parseAllowlist(showOrEmpty(`${sha}:${ALLOWLIST_REL}`)));
      } catch (err) {
        problems.push(
          `commit ${sha.slice(0, 8)}: agent trailer + invalid ${ALLOWLIST_REL}: ${err instanceof Error ? err.message : err}`,
        );
        continue;
      }
      if (prevFp !== nextFp) {
        problems.push(
          `commit ${sha.slice(0, 8)}: agent trailer must not change ${ALLOWLIST_REL} entries`,
        );
      }
    }

    for (const p of newShared) {
      problems.push(
        `commit ${sha.slice(0, 8)}: agent trailer must not add new file under shared/ (${p})`,
      );
    }
  }
  return problems;
}

/**
 * @param {object} [opts]
 * @param {string} [opts.root]
 * @param {string} [opts.ref]
 * @param {boolean} [opts.json]
 * @returns {{ ok: boolean, detail: string, entryCount: number, problems: string[] }}
 */
export function checkSharedAllowlist({
  root = REPO,
  ref = DEFAULT_REF,
  json = false,
} = {}) {
  /** @type {string[]} */
  const problems = [];
  let entries = [];
  try {
    entries = loadAllowlist(root);
  } catch (err) {
    problems.push(err instanceof Error ? err.message : String(err));
  }

  if (problems.length === 0) {
    problems.push(...validateEntriesAgainstAdrs(root, entries));
  }

  const base = resolveMergeBase(root, ref);
  if (base) {
    problems.push(...findAgentProtectedPathViolations({ root, base }));
  }

  const ok = problems.length === 0;
  const detail = ok
    ? `OK — ${entries.length} allowlist entr${entries.length === 1 ? "y" : "ies"}; agent-trailer guard clean`
    : problems.join("\n");
  const result = { ok, detail, entryCount: entries.length, problems };
  if (json) {
    // caller prints
  }
  return result;
}

function main(argv = process.argv.slice(2)) {
  let ref = DEFAULT_REF;
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--json") json = true;
    else if (a === "--ref") {
      ref = argv[i + 1] ?? DEFAULT_REF;
      i += 1;
    } else if (a === "--help" || a === "-h") {
      console.log("Usage: node scripts/check-shared-allowlist.mjs [--ref origin/main] [--json]");
      process.exit(0);
    }
  }
  const result = checkSharedAllowlist({ ref, json });
  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    console.log(`check:shared-allowlist — ${result.detail}`);
  } else {
    console.error("check:shared-allowlist FAIL:");
    for (const p of result.problems) console.error(`  - ${p}`);
  }
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
