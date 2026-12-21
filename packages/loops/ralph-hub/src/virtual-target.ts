import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

/** Strukturspiegel von `Source` (guard.ts), damit die Module sich nicht gegenseitig importieren. */
interface VirtualSource {
  read(path: string): string | null;
  list(dir: string): string[];
}

/**
 * EPIC-P96 T96.14 (ADR-0129 Nachtrag 21.12.2026): Startverträge von Fabric-Tasks. Der Hub reicht den Vertragstext
 * als Epic-Text (`LoopDarkGate.contract`); er ersetzt **nur dann** die Epic-Datei im Basis-Stand, wenn es dort keine
 * gibt — eine echte Datei gewinnt immer. Prozessweit, nach Ziel (die Ziele sind eindeutig: `FAB-<Projekt>-<Task>`).
 */
const virtualTargets = new Map<string, string>();
const VIRTUAL_PATH = /^epics\/([A-Za-z0-9][A-Za-z0-9._-]{0,99})\.md$/;

export function registerVirtualTarget(target: string, text: string): void {
  virtualTargets.set(target, text);
}

export const virtualTargetText = (target: string): string | null => virtualTargets.get(target) ?? null;

export const withVirtual = <S extends VirtualSource>(base: S): S => ({
  read: (path) => {
    const real = base.read(path);
    if (real !== null) return real;
    const hit = VIRTUAL_PATH.exec(path);
    return hit ? (virtualTargets.get(hit[1]!) ?? null) : null;
  },
  list: (dir) => {
    const real = base.list(dir);
    if (dir !== "epics" || virtualTargets.size === 0) return real;
    return [...real, ...[...virtualTargets.keys()].map((t) => `${t}.md`).filter((f) => !real.includes(f))];
  },
}) as S;

/**
 * Legt den Vertrag im Worktree als **unversionierte, ausgeschlossene** Datei ab (`info/exclude`): Der Agent kann sie
 * lesen wie jede Epic-Datei, sie taucht aber weder in `git status` noch in einem Commit oder Diff auf.
 */
export function materializeVirtualTarget(workDir: string, target: string): void {
  const text = virtualTargets.get(target);
  if (text === undefined) return;
  const file = join(workDir, "epics", `${target}.md`);
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, { mode: 0o644 });
  try {
    const raw = execFileSync("git", ["rev-parse", "--git-path", "info/exclude"], { cwd: workDir, encoding: "utf8" }).trim();
    const exclude = isAbsolute(raw) ? raw : resolve(workDir, raw);
    const line = `/epics/${target}.md`;
    const current = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
    if (!current.split("\n").includes(line)) {
      mkdirSync(dirname(exclude), { recursive: true });
      appendFileSync(exclude, `${current === "" || current.endsWith("\n") ? "" : "\n"}${line}\n`);
    }
  } catch {
    /* ohne Exclude bliebe die Datei sichtbar — dann blockt der Wächter laut statt still zu committen */
  }
}
