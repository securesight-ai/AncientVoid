/**
 * EPIC-P130: die Learning-Loop bekommt zwei getrennte Zugänge — und der Hub sorgt dafür, dass es beide gibt (ADR-0180).
 *
 * `~/.agents/learning-loop/global.md` enthält ausschließlich projektübergreifende Regeln. Die Projektdatei ergänzt
 * Orte, Bereiche und Werkzeuge genau dieses Projekts. Führt das Projekt selbst eine `docs/learning-loop.md`, gilt sie.
 * Sonst legt der Hub eine neben der globalen an: Fremde Repos ändert er nicht ungefragt (ADR-0153), und eine neue
 * Datei im Arbeitsbaum hielte Direktstart und Main-Sync auf. Vorhandenes überschreibt er nie.
 *
 * EPIC-P132 (ADR-0187): Stand, Versuche und Entscheidungen, die das Projekt nicht selbst im Repo führt, legt der Hub im
 * Ordner neben der Projektdatei an. Die globale Datei hebt er nur, wenn sie wörtlich einer früheren Fassung entspricht.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LEARNING_LOOP_GLOBAL_DEFAULT, LEARNING_LOOP_PROJECT_DEFAULT, type LearningLoopState, type LearningPlaces } from "@ancientvoid/contracts";
import { choosePlaces, PLACE_KINDS } from "../features/project-memory/domain/places.ts";

const template = (name: string): string => readFileSync(fileURLToPath(new URL(`../../../../docs/${name}`, import.meta.url)), "utf8");
const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

/**
 * Frühere Fassungen der globalen Datei, die der Hub durch die aktuelle ersetzen darf: die beiden Stände von
 * `docs/learning-loop-global.md` vor Fassung 2 und die ausgelieferte „Fassung 1“. Alles andere hat ein Mensch geändert.
 */
const FORMER_GLOBAL = new Set([
  "af3910a4d5dc94d4060ff2e9f51064fab315f551ff40dbfead291da6151e1ca5",
  "0d743f66504a59ee49be2f66de03946454e4ba2f87f5908915b1ebfc1b0aed40",
  "347062637412bcf566a20d03a41a2c60fa6923a2238fa70662a4c9d3e091e686",
]);

const progressText = (name: string): string =>
  `# Stand ${name}\n\nNoch kein Stand. Am Ende der Arbeit eine Seite: Ziel, Erledigt mit Beleg, In Arbeit, Nächste Schritte, Entscheidungen.\n`;

export function createLearningLoop(warn: (msg: string, fields: Record<string, unknown>) => void): (project: string) => LearningLoopState {
  const failed = new Set<string>();
  const checked = new Set<string>();
  const fail = (path: string, err: unknown): void => {
    if (failed.has(path)) return;
    failed.add(path);
    warn("learning loop file not created", { path, err: String(err) });
  };
  /** Legt die Datei an, wenn sie fehlt. Scheitert das, erfährt es das Log einmal, und der Agent bekommt den Auftrag. */
  const ensure = (path: string, text: () => string): boolean => {
    if (existsSync(path)) return true;
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text(), { flag: "wx" });
    } catch (err) {
      // Eine zweite Session war schneller: dann gibt es die Datei jetzt.
      if (!existsSync(path)) fail(path, err);
    }
    return existsSync(path);
  };
  const ensureDir = (path: string): void => {
    if (existsSync(path)) return;
    try {
      mkdirSync(path, { recursive: true });
    } catch (err) {
      fail(path, err);
    }
  };
  /** ADR-0187 §4: einmal je Prozess prüfen; nur eine wörtlich bekannte frühere Fassung wird ersetzt. */
  const upgradeGlobal = (path: string): void => {
    if (checked.has(path)) return;
    checked.add(path);
    try {
      const now = template("learning-loop-global.md");
      const text = readFileSync(path, "utf8");
      if (text === now) return;
      if (!FORMER_GLOBAL.has(sha256(text))) {
        warn("learning loop global file differs from every known version, kept", { path });
        return;
      }
      writeFileSync(`${path}.neu`, now);
      renameSync(`${path}.neu`, path);
    } catch (err) {
      warn("learning loop global file not upgraded", { path, err: String(err) });
    }
  };
  return (project) => {
    const raw = process.env.ANCIENTVOID_LEARNING_LOOP_GLOBAL?.trim();
    const global = raw ? (isAbsolute(raw) ? raw : join(homedir(), raw)) : LEARNING_LOOP_GLOBAL_DEFAULT.replace(/^~/, homedir());
    const globalExisted = existsSync(global);
    const globalExists = ensure(global, () => template("learning-loop-global.md"));
    if (globalExisted) upgradeGlobal(global);
    const root = resolve(project);
    const own = join(root, LEARNING_LOOP_PROJECT_DEFAULT);
    const ownLoop = existsSync(own);
    const chosen = choosePlaces((rel) => existsSync(join(root, rel)), ownLoop);
    if (ownLoop) {
      const places = { progress: chosen.progress.rel, sim: chosen.sim.rel, adr: chosen.adr.rel };
      return { global, project: own, globalExists, projectExists: true, places };
    }
    const name = basename(root).replace(/[^\p{L}\p{N}_.-]+/gu, "-") || "projekt";
    const path = join(dirname(global), "projekte", `${name}-${sha256(root).slice(0, 8)}.md`);
    const projectExists = ensure(path, () =>
      template("learning-loop-projekt-vorlage.md").replace("<Projektname>", name)
        .replace("Diese Datei ergänzt", `Gilt für \`${root}\`. Führt das Projekt selbst eine \`${LEARNING_LOOP_PROJECT_DEFAULT}\`, gilt stattdessen die.\n\nDiese Datei ergänzt`));
    // Im Repo relativ (gilt im Arbeitsbaum der Session), sonst absolut im Ordner neben der Projektdatei.
    const managed = path.replace(/\.md$/, "");
    const places: LearningPlaces = { progress: "", sim: "", adr: "" };
    for (const kind of PLACE_KINDS) {
      const place = chosen[kind];
      places[kind] = place.inRepo ? place.rel : join(managed, place.rel);
      // Liegt schon die Projektdatei nicht, scheitert der Ordner daneben auch; das Log hat es dann schon.
      if (place.inRepo || !projectExists) continue;
      if (kind === "progress") ensure(places[kind], () => progressText(name));
      else ensureDir(places[kind]);
    }
    return { global, project: path, globalExists, projectExists, places };
  };
}
