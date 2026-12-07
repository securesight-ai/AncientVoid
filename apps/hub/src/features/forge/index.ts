/**
 * EPIC-P106 T106.49: öffentliche Tür der Forge-Fläche (GitLab im Session-Kontext). Die Fabrik
 * bekommt genau ein Pflicht-Objekt (D4): Datenverzeichnis und glab-Config. Der glab-Prozess
 * (`infrastructure/glab-runner.ts`) wird hier an den Hafen `GlabRunner` der Anwendungsschicht gelegt.
 */
import { ForgeService } from "./infrastructure/forge-service.ts";
import type { ForgeServiceApi } from "./application/ports.ts";
import { glabRunnerFromConfig } from "./infrastructure/glab-runner.ts";


export interface ForgePorts {
  /** Wurzel unter dem Datenverzeichnis — Journal und Traces liegen unter `forge/`. */
  dataRoot: string;
  /** glab-Kommando, optionaler Host, optionale Token-Datei (erste Zeile) aus der Config. */
  gitlab: { command: string; host?: string | undefined; tokenFile?: string | undefined };
}

export interface ForgeFeature {
  service: ForgeServiceApi;
}

export function createForgeFeature(ports: ForgePorts): ForgeFeature {
  return {
    service: new ForgeService({
      dataRoot: ports.dataRoot,
      runner: glabRunnerFromConfig(ports.gitlab),
    }),
  };
}
