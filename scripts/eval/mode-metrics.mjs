/**
 * EPIC-P117 T117.17 (AC-P117-10): Planung und Auswertung der Messreihe „Arbeitsweise“, ohne Ein- und
 * Ausgabe. Drei Arbeitsweisen erledigen dieselben eingefrorenen Aufgaben aus dem P84-Korpus:
 *   einzel-*  Eine Session, zwei Züge (umsetzen, dann prüfen und korrigieren), beide auf einem Modell.
 *   folge-*   Eine Session, Zug 1 auf dem günstigen Modell, Zug 2 nach dauerhafter Wahl (S49) auf dem
 *             starken. Die Einmalwahl („Nur diese Nachricht“) meldet nur der Claude-Adapter
 *             (ADR-0155 §2) und bleibt hier ungemessen.
 *   swarm-*   Ein Swarm plant mit demselben Modell und arbeitet in Worker-Worktrees (ADR-0064).
 * `spur: "lokal"` legt eine Zelle in die eigene Spur: die lokale Engine hat zwei Slots.
 */
export const ADAPTER = "opencode";
export const MODELS = {
  stark: "zai-coding-plan/glm-5.4",
  guenstig: "zai-coding-plan/glm-5.3-flash",
  deepseek: "opencode/deepseek-v4.1-flash-free",
  lokal: "evo-local/halogen-qwen3.8-flash-next-uncensored-iq4xs",
};

export const CELLS = {
  "einzel-glm-5.4": { mode: "session", first: MODELS.stark, second: MODELS.stark, baselines: [] },
  "einzel-glm-5.3-flash": { mode: "session", first: MODELS.guenstig, second: MODELS.guenstig, baselines: [] },
  "einzel-deepseek-flash": { mode: "session", first: MODELS.deepseek, second: MODELS.deepseek, baselines: [] },
  "einzel-lokal": { mode: "session", first: MODELS.lokal, second: MODELS.lokal, baselines: [], spur: "lokal" },
  "folge-flash-dann-5.4": {
    mode: "session", first: MODELS.guenstig, second: MODELS.stark, judgeFirst: true,
    baselines: ["einzel-glm-5.4", "einzel-glm-5.3-flash"],
  },
  "swarm-glm-5.3-flash": { mode: "swarm", model: MODELS.guenstig, maxParallel: 3, baselines: ["einzel-glm-5.3-flash"] },
  "swarm-lokal": { mode: "swarm", model: MODELS.lokal, maxParallel: 2, baselines: ["einzel-lokal"], spur: "lokal" },
  // Ohne GLM (Coding-Plan erschöpft am 23.12.2026): dieselben drei Arbeitsweisen mit dem lokalen Modell als billiger Stufe.
  "folge-lokal-dann-deepseek": {
    mode: "session", first: MODELS.lokal, second: MODELS.deepseek, judgeFirst: true,
    baselines: ["einzel-deepseek-flash", "einzel-lokal"], spur: "lokal",
  },
  "swarm-deepseek-flash": { mode: "swarm", model: MODELS.deepseek, maxParallel: 3, baselines: ["einzel-deepseek-flash"] },
};

export const DEFAULT_CELLS = [
  "folge-flash-dann-5.4", "einzel-glm-5.4", "swarm-glm-5.3-flash", "einzel-glm-5.3-flash",
  "einzel-deepseek-flash", "einzel-lokal", "swarm-lokal",
];
/** Drei kleine Aufgaben des Korpus: je ein bis zwei Dateien im zulässigen Umfang, klare Schnittstelle. */
export const DEFAULT_TASKS = ["millions-format", "continue-link", "halogen-endpoints"];

const TOOL_SCOPE = (task) => `Arbeite nur in diesem Workspace. Zulässige Quelldateien für die Abnahme: ${task.editable.join(", ")}.`;
export const IMPLEMENT = (task) => `${task.prompt}\n\n${TOOL_SCOPE(task)}\nImplementiere und prüfe die Änderung.`;
export const REVIEW = (task) => `Prüfe jetzt deine Änderung gegen den Auftrag: Lies die geänderten Stellen, führe die vorhandenen Tests der betroffenen Dateien aus und korrigiere, was der Auftrag verlangt. Halte den zulässigen Dateiumfang ein: ${task.editable.join(", ")}. Ende mit einer kurzen Zusammenfassung.`;

export function selectCells(names) {
  const cells = names ?? DEFAULT_CELLS;
  for (const name of cells) if (!CELLS[name]) throw new Error(`Unknown cell ${name}`);
  return cells;
}

/** Was `run` ansteuert: jeden Lauf ohne Ergebnis, die Reihenfolge der Zellen wechselt je Wiederholung (P90 §3.6). */
export function schedule({ records, tasks, cells, repetitions, repeats = [] }) {
  const last = new Map(records.map((record) => [record.key, record]));
  for (const key of repeats) if (!last.has(key)) throw new Error(`--repeat ${key}: no run recorded for this key`);
  const jobs = [];
  for (let repetition = 1; repetition <= repetitions; repetition++) {
    const order = cells.map((_, index) => cells[(index + repetition - 1) % cells.length]);
    for (const task of tasks) {
      for (const cell of order) {
        const key = `${cell}/${task.id}/${repetition}`;
        if (!last.has(key) || repeats.includes(key)) jobs.push({ key, cell, task, repetition });
      }
    }
  }
  return { jobs, nextAttempt: (key) => (last.get(key)?.attempt ?? 0) + 1 };
}

/** Geänderte Pfade aus `git status --porcelain`, getrennt nach zulässigem Umfang, eigenen Tests und allem anderen. */
export function scopeOf(status, editable) {
  if (!Array.isArray(editable)) throw new Error("scopeOf needs the list of editable paths, not the task");
  const allowed = new Set(editable);
  const changed = status.split("\n").filter(Boolean).map((line) => line.slice(3).trim())
    .map((entry) => (entry.includes(" -> ") ? entry.slice(entry.indexOf(" -> ") + 4) : entry))
    .map((path) => path.replace(/\/$/, ""));
  const outside = changed.filter((path) => !allowed.has(path));
  const ownTests = outside.filter((path) => /(^|\/)tests?\//.test(path) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(path));
  return { changed, outside, ownTests };
}

/** Tokens nativer Meldungen wie die Eval-Auswertung (apps/hub …/evaluation.ts): Eingabe einschließlich Cache, Cache, Ausgabe. */
export function tokensOf(events) {
  let input = null;
  let cache = null;
  let output = null;
  let estimated = 0;
  for (const event of events) {
    const split = event.payload?.usage;
    const inTokens = split?.input;
    const outTokens = split?.output;
    if (typeof inTokens !== "number" || typeof outTokens !== "number") continue;
    if (event.tokensSource === "estimated") {
      estimated += 1;
      continue;
    }
    const cacheRead = event.payload.cacheInputTokens ?? 0;
    input = (input ?? 0) + (event.payload.cacheIncluded === true ? inTokens : inTokens + cacheRead + (event.payload.cacheWriteInputTokens ?? 0));
    cache = (cache ?? 0) + cacheRead;
    output = (output ?? 0) + outTokens;
  }
  return { input, cache, output, estimated };
}

/** Tokens je Zug: der Strom wird an jedem `session.turn_end` getrennt; ein Rest ohne Zügenende zählt als letzter Zug. */
export function tokensByTurn(events) {
  const turns = [];
  let current = [];
  for (const event of events) {
    current.push(event);
    if (event.payload?.kind === "session.turn_end") {
      turns.push(tokensOf(current));
      current = [];
    }
  }
  if (current.some((event) => event.payload?.usage !== undefined)) turns.push(tokensOf(current));
  return turns;
}

/** Median, Spanne und Zahl; ohne Werte null, leere Felder zählen nicht. */
export function stats(values) {
  const numbers = values.filter((value) => typeof value === "number" && Number.isFinite(value)).sort((a, b) => a - b);
  if (!numbers.length) return { n: 0, median: null, min: null, max: null };
  const middle = numbers.length >> 1;
  return { n: numbers.length, median: numbers.length % 2 ? numbers[middle] : (numbers[middle - 1] + numbers[middle]) / 2, min: numbers[0], max: numbers.at(-1) };
}

/** Je Zelle: Erfolg, Regelverstöße, Eingriffe und die Streuung der erfolgreichen Läufe. */
export function summarize(records) {
  const accepted = records.filter((record) => record.acceptance === true);
  return {
    runs: records.length,
    accepted: accepted.length,
    acceptanceRate: records.length ? accepted.length / records.length : null,
    aborted: records.filter((record) => record.outcome !== "completed").length,
    violations: records.filter((record) => record.scope.outside.length > 0).length,
    humanInterventions: records.reduce((total, record) => total + (record.humanInterventions ?? 0), 0),
    compactions: records.reduce((total, record) => total + (record.compactions ?? 0), 0),
    lint: records.filter((record) => record.lint === true).length,
    typecheck: records.filter((record) => record.typecheck === true).length,
    input: stats(accepted.map((record) => record.tokens.input)),
    cache: stats(accepted.map((record) => record.tokens.cache)),
    output: stats(accepted.map((record) => record.tokens.output)),
    wall: stats(accepted.map((record) => record.wallMs)),
    tokensMedian: stats(accepted.map((record) => record.tokens.input + record.tokens.output)).median,
    wallMedian: stats(accepted.map((record) => record.wallMs)).median,
  };
}

/** AC-P117-10: Automatik nur bei mindestens gleicher Erfolgsquote, keinen neuen Regelverstößen und geringerem Median für Tokens oder Dauer. */
export function decide({ candidate, baseline }) {
  if (!candidate.runs || !baseline.runs) return { automation: false, reasons: ["ohne vergleichbare Daten bleibt sie aus"] };
  const reasons = [];
  if (candidate.accepted / candidate.runs < baseline.accepted / baseline.runs) reasons.push("Erfolgsquote niedriger als beim Einzelmodell");
  if (candidate.violations > baseline.violations) reasons.push("neue Regelverstöße gegenüber dem Einzelmodell");
  const lower = (value, other) => value !== null && other !== null && value < other;
  if (!lower(candidate.tokensMedian, baseline.tokensMedian) && !lower(candidate.wallMedian, baseline.wallMedian)) {
    reasons.push("weder Tokens noch Dauer im Median geringer");
  }
  return { automation: reasons.length === 0, reasons };
}
