/**
 * EPIC-P132 §3.4: liest die Lernorte eines Projekts beim Aufruf. Kein Index, keine eigene Ablage (ADR-0187): eine zweite
 * Wahrheit neben `sim/INDEX.md` und den Akten soll es nicht geben.
 */
import { isAbsolute, join } from "node:path";
import type { ProjectMemoryView } from "@ancientvoid/contracts";
import { memoryGaps, newestOf, parseDecision, parseExperiment } from "../domain/records.ts";
import type { ReadDeps } from "./ports.ts";

/** Reicht für eine Seite Stand; mehr gehört nicht in die Statusseite (Learning-Loop: eine Seite). */
const STATUS_MAX = 8_000;
const FILE_MAX = 64_000;

export async function readProjectMemory(deps: ReadDeps, project: string): Promise<ProjectMemoryView | null> {
  const places = deps.places(project);
  if (!places) return null;
  const abs = (path: string): string => (isAbsolute(path) ? path : join(project, path));
  const [simDir, adrDir, statusFile] = [abs(places.sim), abs(places.adr), abs(places.progress)];
  const [simFiles, adrFiles] = await Promise.all([deps.files.list(simDir), deps.files.list(adrDir)]);
  const experiments = simFiles.filter((name) => /^P\d+.*\.md$/.test(name));
  const decisions = adrFiles.filter((name) => /^\d+.*\.md$/.test(name));
  const index = join(simDir, "INDEX.md");
  const times = await deps.files.times(project, [statusFile, index, ...experiments.map((f) => join(simDir, f)), ...decisions.map((f) => join(adrDir, f))]);
  const at = (file: string): string | null => times.get(file) ?? null;
  const read = async (dir: string, name: string): Promise<string> => (await deps.files.read(join(dir, name), FILE_MAX)) ?? "";
  const [experimentItems, decisionItems, statusText, skills] = await Promise.all([
    Promise.all(experiments.map(async (name) => parseExperiment(name, await read(simDir, name), at(join(simDir, name))))),
    Promise.all(decisions.map(async (name) => parseDecision(name, await read(adrDir, name), at(join(adrDir, name))))),
    deps.files.read(statusFile, STATUS_MAX + 1),
    deps.files.skills(project),
  ]);
  const byId = <T extends { id: string }>(a: T, b: T): number => b.id.localeCompare(a.id, undefined, { numeric: true });
  experimentItems.sort(byId);
  decisionItems.sort(byId);
  const statusAt = at(statusFile);
  return {
    project,
    readAt: deps.now(),
    status: { path: places.progress, inRepo: !isAbsolute(places.progress), at: statusAt, text: statusText?.slice(0, STATUS_MAX) ?? null, truncated: (statusText?.length ?? 0) > STATUS_MAX },
    experiments: { path: places.sim, inRepo: !isAbsolute(places.sim), items: experimentItems },
    decisions: { path: places.adr, inRepo: !isAbsolute(places.adr), items: decisionItems },
    skills: { names: skills },
    counts: { decisions: decisionItems.length, checked: experimentItems.reduce((sum, item) => sum + item.checked, 0) },
    newestAt: newestOf({ experiments: experimentItems, decisions: decisionItems }),
    gaps: memoryGaps({ experiments: experimentItems, decisions: decisionItems, statusAt, statusExists: statusText !== null, indexAt: at(index) }),
  };
}
