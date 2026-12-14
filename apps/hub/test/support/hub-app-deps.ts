/**
 * Test-Builder für die Eingabe der App-Fabrik `createHubApp` (EPIC-P112 T112.116).
 *
 * `HubAppDeps` ist ein Sammelobjekt mit einem breiten Rand: Wer es von Hand baut, vergisst
 * Felder, ohne dass es auffällt. Tests geben hier nur, was sie prüfen wollen; die fünf
 * Pflicht-Dienste verlangt der Typ, alles andere darf wegbleiben.
 */
import type { HubAppDeps } from "../../src/composition/app-deps.ts";

type Pflicht = Pick<HubAppDeps, "session" | "tokens" | "db" | "registry" | "auth">;

/** Was ein Test setzen darf: die Pflicht-Dienste, alles andere nach Bedarf. */
export type HubAppDepsEingabe = Partial<HubAppDeps> & Pflicht;

export function hubAppDeps(eingabe: HubAppDepsEingabe): HubAppDeps {
  return { ...eingabe };
}
