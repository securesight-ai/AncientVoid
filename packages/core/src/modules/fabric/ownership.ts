import type { FabricOwnership } from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.3: Ownership-Schnittmenge (nie Vereinigung).
 * Ein Child-Pfad bleibt nur, wenn ein Parent-Pfad ihn abdeckt.
 */

/** true, wenn `child` von mindestens einem Parent-Glob abgedeckt wird. */
export function pathCoveredBy(child: string, parents: readonly string[]): boolean {
  for (const p of parents) {
    if (p === "**" || p === "*") return true;
    if (p === child) return true;
    if (p.endsWith("/**")) {
      const prefix = p.slice(0, -3);
      if (child === prefix || child.startsWith(`${prefix}/`)) return true;
      continue;
    }
    if (p.endsWith("/*")) {
      const prefix = p.slice(0, -2);
      const rest = child.startsWith(`${prefix}/`) ? child.slice(prefix.length + 1) : null;
      if (rest !== null && rest.length > 0 && !rest.includes("/")) return true;
      continue;
    }
    if (p.startsWith("*.") && !child.includes("/") && child.endsWith(p.slice(1))) return true;
  }
  return false;
}

function intersectPaths(child: readonly string[], parent: readonly string[]): string[] {
  if (parent.length === 0 || child.length === 0) return [];
  return child.filter((c) => pathCoveredBy(c, parent));
}

function intersectResources(child: readonly string[], parent: readonly string[]): string[] {
  if (parent.length === 0) return [];
  const allowed = new Set(parent);
  return child.filter((r) => allowed.has(r));
}

/** Schnittmenge: Child darf nur, was Parent und Contract beide erlauben. */
export function intersectOwnership(parent: FabricOwnership, contract: FabricOwnership): FabricOwnership {
  return {
    write: intersectPaths(contract.write, parent.write),
    read: intersectPaths(contract.read, parent.read),
    resources: intersectResources(contract.resources, parent.resources),
  };
}
