import { ENTIRE_DARK_TITLE_PREFIX, type LoopDarkTrail } from "@ancientvoid/contracts";
import type { EntireLink, EntireResult } from "@ancientvoid/contracts";
import type { DarkPublication } from "./factory.ts";

const ACTIONS = { created: "angelegt", linked: "um den Branch ergänzt", existing: "bestand schon" } as const;

/**
 * EPIC-P106 T106.78: die Trail-Brücke kommt von außen (Composition). `entire` ist ein
 * Hub-Feature; der Kern kennt nur diese Form — ein Import aus dem Feature wäre eine
 * Schicht-Umkehr, ein Import aus einem anderen Kernmodul hier verengt.
 */
export interface TrailBridge {
  linkBranch(projectRoot: string, input: { branch: string; base: string; title: string; body: string }): Promise<EntireResult<EntireLink>>;
}

/** ADR-0132: aus dem veröffentlichten Branch eines Dark-Laufs wird ein Trail. */
export function darkTrails(entire: TrailBridge): (publication: DarkPublication) => Promise<LoopDarkTrail> {
  return async ({ project, target, branch, baseBranch, prUrl }) => {
    const result = await entire.linkBranch(project, {
      branch,
      base: baseBranch,
      title: `${ENTIRE_DARK_TITLE_PREFIX}${target}`,
      // Kein Auftragstext: er ist fremder Inhalt und gehört nicht nach außen.
      body: `Dark-Lauf ohne Menschen am Ziel ${target}. Pull Request: ${prUrl}`,
    });
    return result.ok
      ? { linked: true, detail: `Trail #${result.number} ${ACTIONS[result.action]}` }
      : { linked: false, detail: result.message };
  };
}
