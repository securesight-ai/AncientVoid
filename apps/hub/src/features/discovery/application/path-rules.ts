import { posix, win32 } from "node:path";

// EPIC-P106 T106.37 (Regel 7, Freigabe Jan 2026-12-09, Schnittplan discovery): dokumentierte Kopie
// aus packages/core/src/platform/paths.ts. Die eingefrorenen Tests rufen die Scanner und
// `outsideRoots` ohne Port auf, ein Port würde ihre Aufrufe brechen. Eigentümer: platform/paths.ts —
// diese Kopie geht bei T106.65 in platform/paths.ts auf. Änderungen immer an beiden Stellen
// (BUG-0175: Pfadvergleich über beide Stile).

export type PathStyle = "win32" | "posix";

export function pathStyle(platform: NodeJS.Platform = process.platform): PathStyle {
  return platform === "win32" ? "win32" : "posix";
}

/** Liegt `child` in `parent` (identisch zählt als innen)? */
export function pathWithin(child: string, parent: string, style: PathStyle = pathStyle()): boolean {
  const impl = style === "win32" ? win32 : posix;
  const rel = impl.relative(impl.resolve(parent), impl.resolve(child));
  if (rel === "") return true;
  if (impl.isAbsolute(rel)) return false; // anderes Laufwerk (win32) oder anderer Stamm
  return rel.split(impl.sep)[0] !== "..";
}
