import { dirname, isAbsolute, join, posix, relative, resolve, sep, win32 } from "node:path";
import { codeIo } from "./io-defaults.ts";
import type { CodeIo } from "./ports.ts";

// EPIC-P106 T106.57 (Regel 7): Strukturkopie der Pfad-Erlaubnis aus dem noch in `core`
// liegenden workspace-Modul — die Code-Flaeche darf nicht dorthin importieren, und
// `presentation/` importiert keine andere Flaeche. Bis zur workspace-Migration (M4)
// gilt dieser Doppelpfad; die Helper spiegeln packages/core/src/platform/paths.ts
// (BUG-0175: Pfadvergleich ueber beide Stile) und packages/core/src/modules/workspace/projects.ts.
// EPIC-P106 T106.30 (Regel 7): Strukturkopie aus dem noch in `core` liegenden workspace-Modul —
// das Feature darf nicht dorthin importieren; bis zur workspace-Migration gilt der Doppelpfad.
// Die Helper spiegeln packages/core/src/platform/paths.ts (BUG-0175: Pfadvergleich über beide Stile).
// EPIC-P112 T112.29: Datei-I/O hinter CodeIo.

type PathStyle = "win32" | "posix";

function pathStyle(platform: NodeJS.Platform = process.platform): PathStyle {
  return platform === "win32" ? "win32" : "posix";
}

/** Liegt `child` in `parent` (identisch zählt als innen)? */
function pathWithin(child: string, parent: string, style: PathStyle = pathStyle()): boolean {
  const impl = style === "win32" ? win32 : posix;
  const rel = impl.relative(impl.resolve(parent), impl.resolve(child));
  if (rel === "") return true;
  if (impl.isAbsolute(rel)) return false; // anderes Laufwerk (win32) oder anderer Stamm
  return rel.split(impl.sep)[0] !== "..";
}

/** Tiefster existierender Ordner auf dem Weg zu `target` (oder `target` selbst). BUG-0171. */
async function nearestExistingAncestor(target: string, io: CodeIo): Promise<string | null> {
  let dir = resolve(target);
  for (;;) {
    const probe = await io.probePath(dir);
    if (probe === "exists") return dir;
    if (probe === "fatal") return null;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * T1.5-4 (security, not optional — AC-P1.5-5): when projectRoots is
 * configured, a session's project path must resolve inside one of them.
 * Resolves symlinks on both sides so a symlink inside an allowed root
 * pointing outside it is rejected, not silently followed. An empty `roots`
 * list means unconfigured — any path allowed (BUG-0171: a missing leaf is
 * allowed when its nearest existing ancestor is inside an allowed root).
 */
export async function isProjectPathAllowed(
  projectPath: string,
  roots: readonly string[],
  io: CodeIo = codeIo(),
): Promise<boolean> {
  if (roots.length === 0) return true;
  const anchor = await nearestExistingAncestor(projectPath, io);
  if (!anchor) return false;
  let realAnchor: string;
  try {
    realAnchor = await io.realpath(anchor);
  } catch {
    return false;
  }
  const tail = relative(anchor, resolve(projectPath));
  if (tail === "..") return false;
  if (tail.startsWith(`..${sep}`) || isAbsolute(tail)) return false;
  const candidate = tail ? join(realAnchor, tail) : realAnchor;
  for (const root of roots) {
    let realRoot: string;
    try {
      realRoot = await io.realpath(root);
    } catch {
      continue;
    }
    if (pathWithin(candidate, realRoot)) return true;
  }
  return false;
}
