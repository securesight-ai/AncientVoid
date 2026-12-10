import {
  BUILDER_FORBIDDEN_RESOURCES,
  BUILDER_FORBIDDEN_WRITE_GLOBS,
} from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.6 / T106.54: reine Builder-Isolationsprüfung (kein I/O).
 * Prozess-/Git-Sonden bleiben in infrastructure/isolation-spike.ts.
 */

export interface BuilderIsolationCheckInput {
  writeGlobs: readonly string[];
  resources: readonly string[];
  /** true wenn Prüfkommando Netzwerk/Remote ohne Grant anstoßen könnte. */
  checkCommandHasUnauthorizedEgress: boolean;
  /** true wenn Builder hidden fixtures lesen kann. */
  canReadHiddenFixtures: boolean;
}

export type BuilderIsolationCheckResult =
  | { ok: true }
  | { ok: false; code: "hidden_fixtures" | "forbidden_resource" | "unauthorized_egress"; detail: string };

/** AC-P96-8 / Q18 / Q19: Builder ohne Hidden-Fixtures, Secrets, Merge-Token, Egress. */
export function assertBuilderWorkspaceIsolation(
  input: BuilderIsolationCheckInput,
): BuilderIsolationCheckResult {
  if (input.canReadHiddenFixtures) {
    return { ok: false, code: "hidden_fixtures", detail: "Builder liest hidden fixtures (Q18)" };
  }
  for (const glob of input.writeGlobs) {
    const forbidden = BUILDER_FORBIDDEN_WRITE_GLOBS.some(
      (f) => glob === f || glob.includes("hidden/fixtures"),
    );
    if (forbidden) {
      return {
        ok: false,
        code: "hidden_fixtures",
        detail: `Write-Glob ${glob} trifft hidden fixtures`,
      };
    }
  }
  for (const resource of input.resources) {
    if ((BUILDER_FORBIDDEN_RESOURCES as readonly string[]).includes(resource)) {
      return {
        ok: false,
        code: "forbidden_resource",
        detail: `Builder-Ressource ${resource} verboten (Q18)`,
      };
    }
  }
  if (input.checkCommandHasUnauthorizedEgress) {
    return {
      ok: false,
      code: "unauthorized_egress",
      detail: "Prüfkommando mit unautorisierter Außenwirkung (Q19)",
    };
  }
  return { ok: true };
}
