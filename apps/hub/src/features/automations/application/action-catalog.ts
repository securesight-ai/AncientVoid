import { join } from "node:path";
import { ActionDefinition, ActionParam } from "@ancientvoid/contracts";
import type { AutomationsIo } from "./ports.ts";

// EPIC-P106 T106.30 (Regel 7): Strukturkopie aus dem noch in `core` liegenden code-Modul —
// das Feature darf nicht dorthin importieren; bis zur code-Migration gilt der Doppelpfad.
// EPIC-P112 T112.22: Datei-I/O hinter AutomationsIo.

/** Read-only git actions every worktree has. */
export const BUILTIN_ACTIONS: ActionDefinition[] = [
  ActionDefinition.parse({ id: "git-status", label: "Git-Status", kind: "git", source: "Git", argv: ["git", "status", "--short", "--branch"], readOnly: true, timeoutMs: 30_000 }),
  ActionDefinition.parse({ id: "git-log", label: "Letzte Commits", kind: "git", source: "Git", argv: ["git", "log", "--oneline", "-n", "15"], readOnly: true, timeoutMs: 30_000 }),
  ActionDefinition.parse({ id: "git-diff-stat", label: "Änderungen (Statistik)", kind: "git", source: "Git", argv: ["git", "diff", "--stat", "HEAD"], readOnly: true, timeoutMs: 30_000 }),
];

/** Namen, die ein Skript-/Make-Ziel tragen darf — nie mit „-“ beginnen, sonst läse sie das Werkzeug als Option. */
const SAFE_NAME = /^[A-Za-z0-9_][\w:.@/-]{0,80}$/;

function slug(prefix: string, name: string): string {
  return `${prefix}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`.slice(0, 41).replace(/-+$/, "");
}

/** ADR-0080: löst eine registrierte Aktion auf (konfiguriert, builtin, erkannt) — dieselbe Reihenfolge wie beim Prechecker. */
export async function resolveAutomationAction(
  actions: ActionDefinition[] | undefined,
  project: string,
  actionId: string,
  io: AutomationsIo,
): Promise<ActionDefinition | undefined> {
  return [...(actions ?? []), ...BUILTIN_ACTIONS, ...(await detectedActions(project, io))].find(a => a.id === actionId);
}

/**
 * Befehle, die das Repo selbst deklariert: `package.json` scripts, `Makefile`-Ziele, `justfile`-Rezepte,
 * ausführbare Dateien in `scripts/` und `bin/` sowie pytest. Nichts wird geraten; jede Aktion läuft ohne
 * Shell als argv im Worktree.
 */
export async function detectedActions(root: string, io: AutomationsIo): Promise<ActionDefinition[]> {
  const out: ActionDefinition[] = [];
  const seen = new Set<string>();
  const add = (def: { id: string; label: string; kind: "test" | "tool"; source: string; argv: string[]; params?: ActionDefinition["params"] }) => {
    let id = def.id;
    for (let n = 2; seen.has(id); n++) id = `${def.id.slice(0, 38)}-${n}`;
    seen.add(id);
    // Werkzeug-Skripte können Server, Emulatoren oder Apps starten — dafür kein Zeitlimit, aber „Stoppen“.
    out.push(ActionDefinition.parse({ ...def, id, label: def.label.slice(0, 60), longRunning: def.kind === "tool" }));
  };
  const isTest = (name: string) => /^(test|spec|e2e|check|lint|typecheck|gate)/i.test(name);

  const pkg = await io.readFileUtf8(join(root, "package.json")).then((t) => JSON.parse(t) as { scripts?: Record<string, string> }).catch(() => null);
  for (const name of Object.keys(pkg?.scripts ?? {})) {
    if (!SAFE_NAME.test(name)) continue;
    const argv = name === "test" ? ["npm", "test"] : ["npm", "run", name];
    add({ id: name === "test" ? "npm-test" : slug("npm", name), label: argv.join(" "), kind: isTest(name) ? "test" : "tool", source: "package.json", argv });
  }

  const makefile = await io.readFileUtf8(join(root, "Makefile")).catch(() => "");
  for (const m of makefile.matchAll(/^([A-Za-z0-9_][\w.-]*):(?![=])/gm)) {
    if (m[1]!.startsWith(".")) continue;
    add({ id: slug("make", m[1]!), label: `make ${m[1]}`, kind: isTest(m[1]!) ? "test" : "tool", source: "Makefile", argv: ["make", m[1]!] });
  }

  const justfile = await io.readFileUtf8(join(root, "justfile")).catch(() => io.readFileUtf8(join(root, "Justfile")).catch(() => ""));
  for (const m of justfile.matchAll(/^([a-z][\w-]*)\s*:(?![=])/gm)) {
    add({ id: slug("just", m[1]!), label: `just ${m[1]}`, kind: isTest(m[1]!) ? "test" : "tool", source: "justfile", argv: ["just", m[1]!] });
  }

  for (const dir of ["scripts", "bin"]) {
    const names = await io.readdir(join(root, dir)).catch(() => [] as string[]);
    for (const name of names.sort().slice(0, 60)) {
      if (!SAFE_NAME.test(name)) continue;
      // stat folgt Symlinks nicht heraus aus dem Worktree: nur reguläre, ausführbare Dateien zählen.
      const info = await io.stat(join(root, dir, name));
      if (!info?.isFile() || (info.mode & 0o111) === 0) continue;
      add({ id: slug(dir, name), label: `${dir}/${name}`, kind: isTest(name) ? "test" : "tool", source: `${dir}/`, argv: [`./${dir}/${name}`] });
    }
  }

  const pyproject = await io.readFileUtf8(join(root, "pyproject.toml")).catch(() => "");
  const pytestIni = await io.readFileUtf8(join(root, "pytest.ini")).then(() => true, () => false);
  if (pytestIni || pyproject.includes("[tool.pytest")) {
    add({
      id: "pytest",
      label: "pytest",
      kind: "test",
      source: "pytest",
      argv: ["python3", "-m", "pytest", "-q", "{path}"],
      params: { path: ActionParam.parse({ description: "Test-Datei oder -Ordner (optional)", optional: true }) },
    });
  }
  return out;
}
