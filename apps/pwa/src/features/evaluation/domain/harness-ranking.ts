export type Result = {
  harness: string; version: string; model: string; effort: string; benchmark: string;
  standardError?: number | null; sample: string; n: number; quality: number; cost: number | null; seconds: number | null;
};

// CSV-Felder dürfen Kommas, Zeilenumbrüche und verdoppelte Anführungszeichen enthalten.
function* csv(text: string) {
  let row: string[] = [];
  let field = "";
  let quoted = false, closed = false;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i] ?? "\n";
    if (field.length > 65536 || row.length >= 256) throw new Error("size");
    if (ch === "\r") continue;
    if (closed && ch !== "," && ch !== "\n") throw new Error("quote");
    if (ch === '"') {
      if (!quoted && field.length) throw new Error("quote");
      if (quoted && text[i + 1] === '"') { field += ch; i++; }
      else { closed = quoted; quoted = !quoted; }
    } else if (!quoted && (ch === "," || ch === "\n")) {
      closed = false;
      row.push(field);
      field = "";
      if (ch === "\n") {
        if (row.length > 1 || row[0]) yield row;
        row = [];
      }
    } else field += ch;
  }
  if (quoted) throw new Error("CSV");
}

// Kurzer Schlüssel für die Stichprobe; der volle Text würde den lokalen Speicher sprengen.
function digest(text: string) {
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return `${text.length}:${(a >>> 0).toString(36)}:${(b >>> 0).toString(36)}`;
}

function metric(value: string) {
  if (!value.trim()) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error("metric");
  return n;
}

export function parseTrials(text: string): Result[] {
  const rows = csv(text.replace(/^\uFEFF/, ""));
  const header = rows.next().value;
  if (!header || new Set(header).size !== header.length) throw new Error("header");
  const groups = new Map<string, { row: Result; tasks: Map<string, Map<string, number>> }>();
  for (const fields of rows) {
    if (fields.length !== header.length) throw new Error("columns");
    const get = (name: string) => {
      const field = fields[header.indexOf(name)];
      if (field == null || field.length > 256) throw new Error(name);
      return field;
    };
    const verdict = get("verdict");
    if (verdict === "infra-excluded") continue;
    const harness = get("harness"), version = get("harness_version"), model = get("model"), effort = get("effort");
    const benchmark = get("benchmark"), task = get("task"), attempt = get("attempt");
    if (![harness, version, model, effort, benchmark, task, attempt].every((x) => x.trim()) ||
        !["pass", "fail"].includes(verdict)) throw new Error("trial");
    const key = JSON.stringify([benchmark, model, effort, harness, version]);
    let group = groups.get(key);
    if (!group) {
      group = { row: { harness, version, model, effort, benchmark, sample: "", n: 0, quality: 0, cost: 0, seconds: 0 }, tasks: new Map() };
      groups.set(key, group);
    }
    const { row, tasks } = group;
    const trials = tasks.get(task) ?? new Map<string, number>();
    if (trials.has(attempt)) throw new Error("duplicate");
    trials.set(attempt, Number(verdict === "pass"));
    tasks.set(task, trials);
    const cost = metric(get("cost_usd")), seconds = metric(get("agent_s"));
    row.cost = cost === null || row.cost === null ? null : row.cost + cost;
    row.seconds = seconds === null || row.seconds === null ? null : row.seconds + seconds;
    row.n++;
  }
  if (!groups.size) throw new Error("empty");
  return Array.from(groups.values(), ({ row, tasks }) => {
    const rates = Array.from(tasks.values(), (v) => [...v.values()].reduce((a, b) => a + b, 0) / v.size);
    const quality = rates.reduce((a, b) => a + b, 0) / rates.length;
    const squares = rates.reduce((sum, rate) => sum + (rate - quality) ** 2, 0);
    return {
      ...row, quality,
      standardError: rates.length > 1 ? Math.sqrt(squares / (rates.length * (rates.length - 1))) : null,
      sample: digest(JSON.stringify([...tasks.keys()].sort().map((id) => [id, [...tasks.get(id)!.keys()].sort()]))),
      cost: row.cost === null ? null : row.cost / row.n,
      seconds: row.seconds === null ? null : row.seconds / row.n,
    };
  });
}

export function rank(rows: Result[], [quality, cost, speed]: number[]) {
  const total = quality + cost + speed;
  if (!total || rows.length < 2 || rows.some((r) => r.benchmark !== rows[0].benchmark ||
      r.sample !== rows[0].sample || (cost && r.cost === null) || (speed && r.seconds === null))) return [];
  function scale(key: "cost" | "seconds") {
    const values = rows.map((r) => r[key] ?? 0);
    const low = Math.min(...values), high = Math.max(...values);
    return (value: number | null) => high === low ? 1 : (high - (value ?? 0)) / (high - low);
  }
  const cheap = scale("cost"), fast = scale("seconds");
  return rows.map((row) => ({
    ...row, score: (quality * row.quality + cost * cheap(row.cost) + speed * fast(row.seconds)) / total,
  })).sort((a, b) => b.score - a.score);
}
