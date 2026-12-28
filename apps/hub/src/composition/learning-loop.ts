/**
 * EPIC-P130: die Learning-Loop bekommt zwei getrennte Zugänge.
 *
 * `~/.agents/learning-loop/global.md` enthält ausschließlich projektübergreifende Regeln.
 * Die Projektdatei ergänzt die Orte, Bereiche und Werkzeuge genau dieses Projekts. Der Hub
 * prüft nur, ob beide sichtbar sind; Inhalte ändern wir hier nicht.
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { LEARNING_LOOP_GLOBAL_DEFAULT, LEARNING_LOOP_PROJECT_DEFAULT, type LearningLoopState } from "@ancientvoid/contracts";

export function learningLoopForProject(project: string): LearningLoopState {
  const rawGlobal = process.env.ANCIENTVOID_LEARNING_LOOP_GLOBAL?.trim();
  const global = rawGlobal
    ? isAbsolute(rawGlobal) ? rawGlobal : join(homedir(), rawGlobal)
    : LEARNING_LOOP_GLOBAL_DEFAULT.replace(/^~/, homedir());
  const root = resolve(project);
  const projectPath = join(root, LEARNING_LOOP_PROJECT_DEFAULT);
  return {
    global,
    project: projectPath,
    globalExists: existsSync(global),
    projectExists: existsSync(projectPath),
  };
}
