#!/usr/bin/env node
/**
 * EPIC-P112 T112.44 — Aufrufgraph zwischen den sessions-Use-Case-Gruppen (§3.6).
 *
 * Liest die sechs Vererbungsketten-Dateien unter
 * apps/hub/src/features/sessions/application/, mappt Methoden auf Gruppen
 * (Tabelle aus EPIC-P112 §3.6 + Fassaden-Aliase), erkennt `this.<methode>(…)`-
 * Kanten und aggregiert sie zu Gruppe→Gruppe.
 *
 * Aufruf: node scripts/sessions-gruppen-graph.mjs [--json] [--repo <path>]
 */
import { readFileSync, existsSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO = dirname(HERE);

/** Reihenfolge = vorgesehene Bauordnung in composition/sessions.ts. */
export const GROUP_ORDER = ["E", "Q", "F", "A", "W", "L", "S", "H", "infrastructure"];

export const GROUP_LABELS = {
  E: "Ereignisse und Meldungen",
  Q: "Abfragen und Auswertung",
  F: "Freigaben, Werkzeuge, Budget",
  A: "Artefakte und Titel",
  W: "Arbeitsplatz",
  L: "Lebenszyklus",
  S: "Steuerung und Warteschlange",
  H: "Halt, Wiederherstellung, Herzschlag",
  infrastructure: "adapter-context",
};

/**
 * Methode → Gruppe. Kern aus EPIC-P112 §3.6; Aliase (Fassade ohne Impl-Suffix,
 * Inferenz-Helfer, öffentliche Queue-Namen) ordnet der Schnittplan zu.
 * @type {Record<string, string>}
 */
export const METHOD_TO_GROUP = {
  // E
  subscribe: "E",
  subscribeFrames: "E",
  publishFrame: "E",
  emitEvents: "E",
  handleEmitFailure: "E",
  emitSystem: "E",
  emitMainSyncBaseEvent: "E",
  recordHubEvents: "E",
  snapshotOf: "E",
  setStatus: "E",
  persist: "E",
  appendCold: "E",
  dispatchDigest: "E",
  onNotification: "E",
  recordNotifications: "E",
  notifications: "E",
  pushNotification: "E",
  pushHubNotification: "E",
  storeNotification: "E",
  // Q
  list: "Q",
  get: "Q",
  require: "Q",
  sessionCounts: "Q",
  getAdapterUsage: "Q",
  discover: "Q",
  toDiscovered: "Q",
  hasLiveWorker: "Q",
  tail: "Q",
  sessionOrigin: "Q",
  tokenTotals: "Q",
  readBlob: "Q",
  writeBlobRef: "Q",
  runEstimate: "Q",
  turnMetrics: "Q",
  turnMetricsSummary: "Q",
  recordTurnMetrics: "Q",
  backfillTurnMetrics: "Q",
  evaluation: "Q",
  listEvaluations: "Q",
  recordEvaluation: "Q",
  openActivities: "Q",
  workdirOf: "Q",
  // F
  applyApprovedSteer: "F",
  requestBudgetTopUp: "F",
  recordApprovalDecision: "F",
  applyApprovedBudgetTopUp: "F",
  applyBudgetTopUp: "F",
  operation: "F",
  createToolPermissions: "F",
  requestToolPermission: "F",
  answerToolQuestion: "F",
  pollToolPermission: "F",
  awaitToolPermission: "F",
  requestAgentAction: "F",
  applyApproved: "F",
  secretHold: "F",
  withAccessHint: "F",
  healWaitingApproval: "F",
  dropOrphanedTools: "F",
  // A
  noteArtifactSignal: "A",
  collectArtifactsAfterTurn: "A",
  saveArtifact: "A",
  requestFocusTitle: "A",
  maybeTitleWithModel: "A",
  suggestFocus: "A",
  // W
  resolveWorkplace: "W",
  holdsCheckout: "W",
  claimDirectCheckout: "W",
  workplacePreview: "W",
  workplaceStatus: "W",
  gateWorkspace: "W",
  runWorkspaceSetup: "W",
  failWorkspace: "W",
  resolveWorkspaceSetup: "W",
  retryWorkspaceSetup: "W",
  workspaceBlocked: "W",
  mainSyncTargets: "W",
  mainSyncSessionWaiting: "W",
  mainSyncCandidates: "W",
  mainSyncSettingsFor: "W",
  lastMainSyncAt: "W",
  mainSyncCheck: "W",
  mainSyncApplyImpl: "W",
  mainSyncApply: "W",
  workspaceStatus: "W",
  workspaceServiceImpl: "W",
  workspaceServiceLogs: "W",
  workspaceService: "W",
  applyToProject: "W",
  teardownWorkspaceOnce: "W",
  tidyWorktree: "W",
  createMirror: "W",
  refreshMirrorImpl: "W",
  refreshMirror: "W",
  ensureWorkdir: "W",
  reprepareWorkspace: "W",
  // L
  createImpl: "L",
  launchAdapter: "L",
  setMetaImpl: "L",
  setArchivedImpl: "L",
  setAutoResumeOnLimitImpl: "L",
  archiveImpl: "L",
  archiveNow: "L",
  deleteImpl: "L",
  deleteNow: "L",
  purgeSessionSidecars: "L",
  purgeSessionFiles: "L",
  resumeImpl: "L",
  resumeNow: "L",
  repairImpl: "L",
  repairNow: "L",
  promptWithSkill: "L",
  handoverDraft: "L",
  handover: "L",
  adapterTurn: "L",
  trackTurn: "L",
  trackPersistentWorker: "L",
  queueLifecycle: "L",
  create: "L",
  delete: "L",
  archive: "L",
  setArchived: "L",
  setMeta: "L",
  setAutoResumeOnLimit: "L",
  resume: "L",
  repair: "L",
  openStopped: "L",
  continueStopped: "L",
  emitPrompt: "L",
  withAttachments: "L",
  automaticResume: "L",
  bindWorker: "L",
  // S
  steerImpl: "S",
  steerNow: "S",
  configure: "S",
  commitSteer: "S",
  commitSteerMeta: "S",
  releaseInFlight: "S",
  inputInFlight: "S",
  hasSeenInput: "S",
  deliverQueued: "S",
  queuedImpl: "S",
  sendQueuedNowImpl: "S",
  unqueueImpl: "S",
  editQueuedImpl: "S",
  chainWork: "S",
  drainNext: "S",
  drainSlot: "S",
  activity: "S",
  registerActivity: "S",
  endActivity: "S",
  scheduleInterruption: "S",
  steer: "S",
  queued: "S",
  sendQueuedNow: "S",
  unqueue: "S",
  editQueued: "S",
  canDrain: "S",
  scheduleDrain: "S",
  submitAndWait: "S",
  reserviereInferenz: "S",
  gebeInferenzFrei: "S",
  inferenzEndpoint: "S",
  inferenzVoll: "S",
  // H
  stopImpl: "H",
  parkImpl: "H",
  parkFor: "H",
  recoverAllImpl: "H",
  shutdownImpl: "H",
  runHeartbeatImpl: "H",
  stop: "H",
  park: "H",
  recoverAll: "H",
  shutdown: "H",
  runHeartbeat: "H",
  // infrastructure
  makeContext: "infrastructure",
  defaultMakeContext: "infrastructure",
};

export const CHAIN_FILES = [
  "session-runtime.ts",
  "session-workspace-base.ts",
  "session-lifecycle-open.ts",
  "session-lifecycle-steer.ts",
  "session-lifecycle-halt.ts",
  "sessions-service.ts",
];

const KEYWORDS = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "return",
  "constructor",
  "super",
  "void",
  "typeof",
  "new",
  "await",
  "throw",
  "else",
  "case",
  "default",
  "try",
  "finally",
  "do",
  "of",
  "in",
  "class",
  "extends",
  "import",
  "export",
  "from",
]);

const METHOD_DEF =
  /^\s*(?:(?:public|protected|private|static|override|async)\s+)+([A-Za-z_][A-Za-z0-9_]*)\s*(?:<[^>]*>)?\s*\(/;
const METHOD_DEF_PLAIN =
  /^\s*(?:async\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*(?:<[^>]*>)?\s*\([^;{]*\)\s*(?::[^{]+)?\s*\{/;
const THIS_CALL = /\bthis\.([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;

/**
 * @param {string} line
 * @returns {string | null}
 */
export function methodNameFromLine(line) {
  const m = line.match(METHOD_DEF) || line.match(METHOD_DEF_PLAIN);
  if (!m) return null;
  const name = m[1];
  if (KEYWORDS.has(name)) return null;
  return name;
}

/**
 * Extrahiert Methodenrümpfe einer Klasse (Brace-Counting ab Definition).
 * @param {string} src
 * @returns {{ name: string, start: number, end: number, body: string }[]}
 */
export function extractMethodBodies(src) {
  const lines = src.split("\n");
  const methods = [];
  for (let i = 0; i < lines.length; i++) {
    const name = methodNameFromLine(lines[i]);
    if (!name) continue;
    let startBrace = -1;
    for (let j = i; j < Math.min(lines.length, i + 20); j++) {
      const trimmed = lines[j].trim();
      if (trimmed.startsWith("//")) continue;
      if (lines[j].includes("{")) {
        startBrace = j;
        break;
      }
      if (j > i && trimmed.endsWith(";") && !trimmed.includes("{")) break;
    }
    if (startBrace < 0) continue;
    let depth = 0;
    let end = startBrace;
    for (let k = startBrace; k < lines.length; k++) {
      for (const ch of lines[k]) {
        if (ch === "{") depth += 1;
        else if (ch === "}") depth -= 1;
      }
      if (depth === 0) {
        end = k;
        break;
      }
    }
    methods.push({
      name,
      start: i,
      end,
      body: lines.slice(startBrace, end + 1).join("\n"),
    });
    i = end;
  }
  return methods;
}

/**
 * @param {string} body
 * @returns {string[]}
 */
export function thisCallsInBody(body) {
  const out = [];
  THIS_CALL.lastIndex = 0;
  let m;
  while ((m = THIS_CALL.exec(body))) out.push(m[1]);
  return out;
}

/**
 * @param {Map<string, Set<string>>} adj group → callees
 * @param {number} [maxLen]
 * @returns {string[][]} elementary cycles (node lists without repeating start at end)
 */
export function elementaryCycles(adj, maxLen = 4) {
  const nodes = [...adj.keys()].sort();
  const found = new Set();
  /** @type {string[][]} */
  const cycles = [];

  /**
   * @param {string} start
   * @param {string} node
   * @param {string[]} path
   */
  function search(start, node, path) {
    if (path.length > maxLen) return;
    for (const n of adj.get(node) ?? []) {
      if (n === start && path.length >= 2) {
        let min = 0;
        for (let i = 1; i < path.length; i++) if (path[i] < path[min]) min = i;
        const rot = [...path.slice(min), ...path.slice(0, min)];
        const key = rot.join("→");
        if (!found.has(key)) {
          found.add(key);
          cycles.push(rot);
        }
      } else if (!path.includes(n) && n >= start) {
        search(start, n, [...path, n]);
      }
    }
  }

  for (const s of nodes) search(s, s, [s]);
  return cycles.sort(
    (a, b) => a.length - b.length || a.join("→").localeCompare(b.join("→")),
  );
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {"bauordnung" | "signale"}
 */
export function cycleEdgeSolution(from, to) {
  const fi = GROUP_ORDER.indexOf(from);
  const ti = GROUP_ORDER.indexOf(to);
  // Bauordnung E→…→H→infrastructure: spätere Gruppe ruft frühere über
  // injizierte Funktionen auf. Frühere→spätere ist der Rückweg (Signale).
  if (fi >= 0 && ti >= 0 && fi > ti) return "bauordnung";
  return "signale";
}

/**
 * @param {string[]} cycle
 * @returns {{ cycle: string, solution: string, edges: { from: string, to: string, via: string }[] }}
 */
export function classifyCycle(cycle) {
  const edges = [];
  for (let i = 0; i < cycle.length; i++) {
    const from = cycle[i];
    const to = cycle[(i + 1) % cycle.length];
    const via = cycleEdgeSolution(from, to);
    edges.push({ from, to, via });
  }
  const forward = edges.filter((e) => e.via === "bauordnung").length;
  const back = edges.filter((e) => e.via === "signale").length;
  // Jeder Zyklus hat ≥1 Rückkante gegen die Bauordnung. Primärlösung:
  // Vorwärts = Funktionsübergabe beim Drahten; Rückweg = SessionSignale.
  // Überwiegt die Rückkante allein (nur Signale-Kanten), bleibt Signale.
  let solution;
  if (forward === 0) solution = "SessionSignale";
  else if (back === 0) solution = "Funktionsübergabe in Bauordnung";
  else solution = "Bauordnung (Vorwärts) + SessionSignale (Rückweg)";
  return { cycle: [...cycle, cycle[0]].join("→"), solution, edges };
}

/**
 * @param {{ repo?: string, chainDir?: string, files?: string[] }} [opts]
 */
export function analyzeSessionsGruppen(opts = {}) {
  const repo = opts.repo ?? DEFAULT_REPO;
  const chainDir =
    opts.chainDir ?? join(repo, "apps/hub/src/features/sessions/application");
  const files = opts.files ?? CHAIN_FILES;

  /** @type {Map<string, { file: string, group: string }>} */
  const methods = new Map();
  /** @type {Map<string, number>} */
  const edgeCounts = new Map();
  /** @type {string[]} */
  const unmapped = [];
  /** @type {string[]} */
  const missingFiles = [];

  for (const file of files) {
    const path = join(chainDir, file);
    if (!existsSync(path)) {
      missingFiles.push(file);
      continue;
    }
    const src = readFileSync(path, "utf8");
    for (const meth of extractMethodBodies(src)) {
      const group = METHOD_TO_GROUP[meth.name];
      if (!group) {
        if (!unmapped.includes(meth.name)) unmapped.push(meth.name);
        continue;
      }
      methods.set(meth.name, { file, group });
      for (const callee of thisCallsInBody(meth.body)) {
        const cg = METHOD_TO_GROUP[callee];
        if (!cg || cg === group) continue;
        const key = `${group}->${cg}`;
        edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
      }
    }
  }
  unmapped.sort();

  /** @type {Map<string, Set<string>>} */
  const adj = new Map(GROUP_ORDER.map((g) => [g, new Set()]));
  /** @type {{ from: string, to: string, count: number }[]} */
  const edges = [];
  for (const [key, count] of [...edgeCounts.entries()].sort()) {
    const [from, to] = key.split("->");
    edges.push({ from, to, count });
    adj.get(from)?.add(to);
  }

  const cycles = elementaryCycles(adj, 4).map(classifyCycle);
  const twoCycles = cycles.filter((c) => c.edges.length === 2);

  return {
    chainDir,
    files,
    missingFiles,
    methodCount: methods.size,
    methods: Object.fromEntries(
      [...methods.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([name, info]) => [name, info]),
    ),
    unmapped,
    edges,
    twoCycles,
    cycles,
    groupOrder: GROUP_ORDER,
  };
}

/**
 * @param {ReturnType<typeof analyzeSessionsGruppen>} result
 */
export function formatMermaid(result) {
  const lines = ["flowchart LR"];
  for (const g of GROUP_ORDER) {
    const label = GROUP_LABELS[g] ?? g;
    lines.push(`  ${g}["${g}: ${label}"]`);
  }
  for (const e of result.edges) {
    lines.push(`  ${e.from} -->|${e.count}| ${e.to}`);
  }
  return lines.join("\n");
}

/**
 * @param {ReturnType<typeof analyzeSessionsGruppen>} result
 */
export function formatText(result) {
  const lines = [];
  lines.push(`sessions-gruppen-graph: ${result.methodCount} Methoden, ${result.edges.length} Gruppen-Kanten`);
  if (result.missingFiles.length) {
    lines.push(`fehlende Dateien: ${result.missingFiles.join(", ")}`);
  }
  if (result.unmapped.length) {
    lines.push(`ohne Gruppe: ${result.unmapped.join(", ")}`);
  }
  lines.push("");
  lines.push("## Kanten (Gruppe → Gruppe)");
  for (const e of result.edges) {
    lines.push(`${e.from} → ${e.to}  (${e.count})`);
  }
  lines.push("");
  lines.push("## 2-Zyklen");
  for (const c of result.twoCycles) {
    lines.push(`${c.cycle}  — ${c.solution}`);
  }
  lines.push("");
  lines.push("## Mermaid");
  lines.push(formatMermaid(result));
  return lines.join("\n");
}

/**
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const out = { json: false, repo: DEFAULT_REPO, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") out.json = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--repo") out.repo = argv[++i] ?? out.repo;
  }
  return out;
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log("Usage: node scripts/sessions-gruppen-graph.mjs [--json] [--repo <path>]");
    return 0;
  }
  const result = analyzeSessionsGruppen({ repo: args.repo });
  if (result.missingFiles.length) {
    console.error(`fehlende Ketten-Dateien: ${result.missingFiles.join(", ")}`);
    return 1;
  }
  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(formatText(result));
  }
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
