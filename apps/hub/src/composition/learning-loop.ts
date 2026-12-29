/**
 * EPIC-P130: die Learning-Loop bekommt zwei getrennte Zugänge — und der Hub sorgt dafür, dass es beide gibt (ADR-0180).
 *
 * `~/.agents/learning-loop/global.md` enthält ausschließlich projektübergreifende Regeln. Die Projektdatei ergänzt
 * Orte, Bereiche und Werkzeuge genau dieses Projekts. Führt das Projekt selbst eine `docs/learning-loop.md`, gilt sie.
 * Sonst legt der Hub eine neben der globalen an: Fremde Repos ändert er nicht ungefragt (ADR-0153), und eine neue
 * Datei im Arbeitsbaum hielte Direktstart und Main-Sync auf. Vorhandenes überschreibt er nie.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LEARNING_LOOP_GLOBAL_DEFAULT, LEARNING_LOOP_PROJECT_DEFAULT, type LearningLoopState } from "@ancientvoid/contracts";

const template = (name: string): string => readFileSync(fileURLToPath(new URL(`../../../../docs/${name}`, import.meta.url)), "utf8");

export function createLearningLoop(warn: (msg: string, fields: Record<string, unknown>) => void): (project: string) => LearningLoopState {
  const failed = new Set<string>();
  /** Legt die Datei an, wenn sie fehlt. Scheitert das, erfährt es das Log einmal, und der Agent bekommt den Auftrag. */
  const ensure = (path: string, text: () => string): boolean => {
    if (existsSync(path)) return true;
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text(), { flag: "wx" });
    } catch (err) {
      // Eine zweite Session war schneller: dann gibt es die Datei jetzt.
      if (!existsSync(path) && !failed.has(path)) {
        failed.add(path);
        warn("learning loop file not created", { path, err: String(err) });
      }
    }
    return existsSync(path);
  };
  return (project) => {
    const raw = process.env.ANCIENTVOID_LEARNING_LOOP_GLOBAL?.trim();
    const global = raw ? (isAbsolute(raw) ? raw : join(homedir(), raw)) : LEARNING_LOOP_GLOBAL_DEFAULT.replace(/^~/, homedir());
    const globalExists = ensure(global, () => template("learning-loop-global.md"));
    const root = resolve(project);
    const own = join(root, LEARNING_LOOP_PROJECT_DEFAULT);
    if (existsSync(own)) return { global, project: own, globalExists, projectExists: true };
    const name = basename(root).replace(/[^\p{L}\p{N}_.-]+/gu, "-") || "projekt";
    const path = join(dirname(global), "projekte", `${name}-${createHash("sha256").update(root).digest("hex").slice(0, 8)}.md`);
    const projectExists = ensure(path, () =>
      template("learning-loop-projekt-vorlage.md").replace("<Projektname>", name)
        .replace("Diese Datei ergänzt", `Gilt für \`${root}\`. Führt das Projekt selbst eine \`${LEARNING_LOOP_PROJECT_DEFAULT}\`, gilt stattdessen die.\n\nDiese Datei ergänzt`));
    return { global, project: path, globalExists, projectExists };
  };
}
