import type { HostStufe } from "../domain/netz-model.ts";
import { ampelText } from "./netz-texte.ts";

/** Die Ampel eines Hosts — Farbe über die Stufe, der Name für Screenreader. */
export function Ampel({ level }: { level: HostStufe }) {
  return <span class="netz-ampel" data-level={level} role="img" aria-label={ampelText(level)} />;
}
