import type { AccessProposalRecord } from "@ancientvoid/contracts";

/**
 * EPIC-P124 T124.5 (ADR-0166): die Adresse, unter der die Eingabe-Origin das Formular zeigt. Der
 * Vorschlag reist im URL-Fragment — er geht damit in keine Anfrage und in kein Protokoll des
 * Eingabedienstes. Ohne Vorschlag öffnet die Seite das leere Formular.
 */
export function entryWindowUrl(entryOrigin: string, proposal: AccessProposalRecord | null, secretName?: string): string {
  if (proposal === null) {
    const hint = secretName && /^[A-Z][A-Z0-9_]{0,63}$/.test(secretName) ? `#secret=${secretName}` : "";
    return `${entryOrigin}/${hint}`;
  }
  const shown = {
    name: proposal.name,
    secret: proposal.secret,
    target: proposal.target,
    header: proposal.header,
    template: proposal.template,
    check: proposal.check,
    paths: proposal.paths,
    reason: proposal.reason,
    origin: proposal.origin,
  };
  return `${entryOrigin}/#p=${base64Url(JSON.stringify(shown))}`;
}

/** Base64 mit `-` und `_` statt `+` und `/`, ohne `=` — für ein URL-Fragment. */
export function base64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
