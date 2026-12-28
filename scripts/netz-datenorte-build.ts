/**
 * EPIC-P110 T110.6 (ADR-0154 §2): die Soll-Datei `datenorte.yaml` aus der maschinenlesbaren Beilage des
 * Vault-SSOT erzeugen.
 *
 *   node scripts/netz-datenorte-build.ts --ssot <Vault>/20_systems/network/SSOT-Netz.md [--out <Datei>] [--check]
 *
 * Ohne `--out` schreibt es die Fassung im Repo. Mit `--check` schreibt es nichts und endet mit 1, wenn die
 * Fassung im Repo von der Beilage abweicht — das ist der Fall „Soll veraltet“ aus dem Premortem des Epics.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beilage, liesDatenorte, schreibeDatenorte } from "../apps/hub/src/features/netz/infrastructure/datenorte.ts";

const ZIEL = fileURLToPath(new URL("../apps/hub/src/features/netz/infrastructure/datenorte.yaml", import.meta.url));

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const ssot = argument("--ssot");
if (!ssot || process.argv.includes("--help")) {
  console.error("Nutzung: node scripts/netz-datenorte-build.ts --ssot <Vault>/20_systems/network/SSOT-Netz.md [--out <Datei>] [--check]");
  process.exit(2);
}

try {
  const text = schreibeDatenorte(liesDatenorte(beilage(readFileSync(ssot, "utf8"))));
  const ziel = argument("--out") ?? ZIEL;
  if (process.argv.includes("--check")) {
    const stand = readFileSync(ziel, "utf8");
    if (stand === text) {
      console.log(`datenorte.yaml entspricht der Beilage (${ziel})`);
    } else {
      console.error(`datenorte.yaml ist veraltet: die Beilage in ${ssot} weicht ab (${ziel}) — neu erzeugen und als MR einreichen`);
      process.exit(1);
    }
  } else {
    writeFileSync(ziel, text);
    console.log(`datenorte.yaml geschrieben (${ziel})`);
  }
} catch (error) {
  console.error(`datenorte-build: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
