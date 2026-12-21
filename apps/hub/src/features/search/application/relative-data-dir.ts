import { isAbsolute, relative, resolve } from "node:path";

/** BUG-0014: dataDir's path relative to the project, when it's actually
 * nested inside it (the common case that triggers the worktree-duplicate
 * bug — see qmd-search's doc comment) — undefined (no exclusion)
 * otherwise, never a guess. */
export function relativeDataDir(projectPath: string, dataDir: string): string | undefined {
  const rel = relative(resolve(projectPath), resolve(dataDir));
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return undefined;
  return rel;
}
