import { accessSync, constants } from "node:fs";
import { basename, delimiter } from "node:path";

/**
 * ADR-0087 Nachtrag 2026-11-28: herdr als Terminal-Ziel. Nutzerentscheid —
 * die Evaluation 2026-10-26 (Option C, „Ideen übernehmen") bleibt für die
 * Runner-Ebene unberührt; der herdr-Client läuft hier schlicht als TUI im
 * bestehenden Terminal-Tab (der herdr-Server hält die Panes, Sitzungen
 * überleben damit Hub-Restarts — schließt die K7-Flüchtigkeit für dieses
 * Ziel). Erkennung aus PATH, vor den Shells, config first bleibt.
 */

export interface HerdrConfigLike {
  id: string;
  label?: string | undefined;
  ssh?: string | undefined;
  local?: boolean | undefined;
  shell?: string | undefined;
}

export interface HerdrTerminalTarget {
  id: string;
  label: string;
  local: true;
  shell: string;
}

function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Erste ausführbare `herdr` im PATH. Relative PATH-Einträge werden
 * übersprungen — ihre Auflösung hinge am cwd des Hub-Prozesses.
 */
export function findHerdrOnPath(
  pathEnv: string,
  executable: (path: string) => boolean = isExecutable,
): string | null {
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir.startsWith("/")) continue;
    const candidate = `${dir}/herdr`;
    if (executable(candidate)) return candidate;
  }
  return null;
}

/**
 * Ziel-Eintrag für die auf dem Hub-Host installierte herdr-CLI, oder null.
 * Übersprungen, wenn die Config die id `herdr` schon belegt oder ein
 * lokales Config-Ziel bereits herdr startet — die Betreiber-Integration
 * bleibt autoritativ.
 */
export function herdrTerminalTarget(
  configured: readonly HerdrConfigLike[],
  herdrPath: string | null,
): HerdrTerminalTarget | null {
  if (herdrPath === null) return null;
  if (configured.some((t) => t.id === "herdr")) return null;
  if (configured.some((t) => t.local === true && basename(t.shell ?? "bash") === "herdr")) return null;
  return { id: "herdr", label: "Herdr", local: true, shell: herdrPath };
}
