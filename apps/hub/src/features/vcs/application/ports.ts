import type { VcsSurfacesReport } from "@ancientvoid/contracts";

/** Was vcs über die Herkunft eines Repos wissen muss; forge und entire deuten die Origin-URL. */
export interface VcsOrigins {
  /** Origin-URL des Repos; null ohne Remote oder wenn git nicht antwortet. */
  remoteUrl(root: string): Promise<string | null>;
  /** Wirft, wenn die URL keine https-/ssh-Git-Remote ist. */
  parseRemoteUrl(origin: string): { host: string; projectPath: string };
  /** Ob die Origin-URL auf ein Entire-Repo zeigt. */
  parseEntireOrigin(origin: string): boolean;
}

export interface VcsSurfacesInput {
  /** Absoluter Workdir der Session bzw. Projektwurzel. */
  root: string;
  /** Ob die Session bereits einen Forge-MR verknüpft hat. */
  forgeLinked?: boolean;
}

/** Öffentliche Anwendungs-API des VCS-Features. */
export interface VcsApi {
  list(input: VcsSurfacesInput): Promise<VcsSurfacesReport>;
}
