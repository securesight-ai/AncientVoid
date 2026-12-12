/**
 * EPIC-P112 T112.29: gemeinsame Pfad-Sperre für Baum und Datei-Lesewege.
 */
import { isAbsolute, relative, resolve, sep } from "node:path";
import { realpath } from "node:fs/promises";

const clean = (rel: string) => rel.split(sep).join("/").replace(/^\.\//, "").replace(/\/$/, "");

/** Pfad innerhalb der Root (Datei ODER Ordner), über Symlinks aufgelöst; `.git`-Interna und Ausbrüche → null. */
export async function containedPath(root: string, path: string): Promise<{ real: string; rel: string } | null> {
  if (isAbsolute(path) || path.includes("\0")) return null;
  try {
    const realRoot = await realpath(root);
    const real = await realpath(resolve(root, path || "."));
    if (real !== realRoot && !real.startsWith(realRoot + sep)) return null;
    const rel = relative(realRoot, real);
    if (rel.split(sep).includes(".git")) return null;
    return { real, rel: clean(rel) };
  } catch {
    return null;
  }
}
