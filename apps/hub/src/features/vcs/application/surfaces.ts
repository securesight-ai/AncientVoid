import type { VcsSurfacesReport } from "@ancientvoid/contracts";
import { surfacesFor, webUrl } from "../domain/surfaces.ts";
import type { VcsOrigins, VcsSurfacesInput } from "./ports.ts";

/**
 * Verfügbare Versionsflächen für ein Repo. Nur was wirklich angebunden ist —
 * leere Liste = kein Git / kein erkennbarer Provider.
 */
export async function listVcsSurfaces(
  deps: { isGitWorkTree(root: string): Promise<boolean>; origins: VcsOrigins },
  input: VcsSurfacesInput,
): Promise<VcsSurfacesReport> {
  if (!(await deps.isGitWorkTree(input.root))) return { surfaces: [] };

  const origin = await deps.origins.remoteUrl(input.root);
  let host: string | null = null;
  let projectPath: string | null = null;
  let external: string | null = null;
  if (origin) {
    try {
      const id = deps.origins.parseRemoteUrl(origin);
      host = id.host;
      projectPath = id.projectPath;
      external = webUrl(id.host, id.projectPath);
    } catch {
      host = null;
    }
  }

  return surfacesFor({
    host,
    projectPath,
    externalUrl: external,
    forgeLinked: input.forgeLinked === true,
    entire: origin ? deps.origins.parseEntireOrigin(origin) : false,
  });
}
