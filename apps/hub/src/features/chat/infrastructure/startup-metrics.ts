import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface StartupLogSource {
  id: string;
  adapter: string;
  path: string;
  start: string;
  ready: string;
  engine?: string | undefined;
  model?: string | undefined;
  maxAgeHours?: number | undefined;
}

export interface StartupMetric {
  adapter: string;
  engine: string;
  model: string;
  turns: number;
  medianMs: number;
  lastAt: number;
}

const TIMESTAMP = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/;

function parseStamp(text: string): number | null {
  const m = TIMESTAMP.exec(text);
  if (!m) return null;
  const at = new Date(`${m[1]}T${m[2]}`).getTime();
  return Number.isFinite(at) ? at : null;
}

function firstCapture(re: RegExp, text: string): string | null {
  const m = re.exec(text);
  if (!m) return null;
  return m.slice(1).find((group) => group !== undefined)?.trim() ?? null;
}

function nearestModel(lines: readonly string[], from: number, re: RegExp): string | null {
  for (let i = from; i < Math.min(lines.length, from + 6); i += 1) {
    const found = firstCapture(re, lines[i] ?? "");
    if (found !== null) return found;
  }
  return null;
}

function resolvePath(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  return path;
}

function median(values: readonly number[]): number {
  const d = [...values].sort((a, b) => a - b);
  return Math.round(d[Math.floor((d.length - 1) / 2)]!);
}

function tail(text: string): string[] {
  const lines = text.split(/\r?\n/);
  return lines.length > 20_000 ? lines.slice(-20_000) : lines;
}

function oneSource(source: StartupLogSource): { groups: StartupMetric[]; errors: string[] } {
  const groups = new Map<string, { adapter: string; engine: string; model: string; starts: number[]; lastAt: number }>();
  try {
    const startRe = new RegExp(source.start);
    const readyRe = new RegExp(source.ready);
    const engineRe = source.engine ? new RegExp(source.engine) : null;
    const modelRe = source.model ? new RegExp(source.model) : null;
    const maxAgeMs = (source.maxAgeHours ?? 30) * 60 * 60 * 1000;
    const lines = tail(readFileSync(resolvePath(source.path), "utf8"));
    let startedAt: number | null = null;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? "";
      const at = parseStamp(line);
      if (at === null) continue;
      if (startRe.test(line)) {
        startedAt = at;
        continue;
      }
      if (!readyRe.test(line)) continue;
      if (startedAt === null) continue;
      const duration = at - startedAt;
      const engine = (engineRe ? firstCapture(engineRe, line) : null) ?? firstCapture(readyRe, line);
      const model = modelRe ? nearestModel(lines, i + 1, modelRe) : firstCapture(readyRe, line);
      startedAt = null;
      if (duration < 0 || duration > maxAgeMs || !engine || !model) continue;
      const key = `${source.adapter}|${engine}|${model}`;
      const group = groups.get(key) ?? { adapter: source.adapter, engine, model, starts: [], lastAt: at };
      group.starts.push(duration);
      group.lastAt = Math.max(group.lastAt, at);
      groups.set(key, group);
    }
  } catch (cause) {
    return { groups: [], errors: [`${source.id}: ${cause instanceof Error ? cause.message : String(cause)}`] };
  }
  return {
    groups: [...groups.values()].map((g) => ({
      adapter: g.adapter,
      engine: g.engine,
      model: g.model,
      turns: g.starts.length,
      medianMs: median(g.starts),
      lastAt: g.lastAt,
    })),
    errors: [],
  };
}

export function readStartupMetrics(sources: readonly StartupLogSource[]): { groups: StartupMetric[]; errors: string[] } {
  const groups: StartupMetric[] = [];
  const errors: string[] = [];
  for (const source of sources) {
    const one = oneSource(source);
    groups.push(...one.groups);
    errors.push(...one.errors);
  }
  return { groups, errors };
}
