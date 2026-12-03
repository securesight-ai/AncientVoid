import { isAbsolute, relative, resolve } from "node:path";

/** Kopie aus search (ADR-0146 T101.27) — dataDir relativ zum Projekt. */
export function relativeDataDir(projectPath: string, dataDir: string): string | undefined {
  const rel = relative(resolve(projectPath), resolve(dataDir));
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return undefined;
  return rel;
}
