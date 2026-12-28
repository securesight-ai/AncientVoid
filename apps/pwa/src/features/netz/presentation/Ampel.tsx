import type { NetzLevel } from "@ancientvoid/contracts";
import { ampelText } from "./netz-texte.ts";

/** Die Ampel eines Hosts — Farbe über die Stufe, der Name für Screenreader. */
export function Ampel({ level }: { level: NetzLevel }) {
  return <span class="netz-ampel" data-level={level} role="img" aria-label={ampelText(level)} />;
}
