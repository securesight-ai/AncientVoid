/**
 * EPIC-P15 T15.5: reine Titel-Bereinigung — Modell-Aufruf bleibt außerhalb der Domain.
 */

/** The first line of a model answer, cleaned; null when it is not usable as a title. */
export function cleanModelTitle(raw: string): string | null {
  const noThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const line = noThink
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!line) return null;
  const text = line
    .replace(/^(?:titel|title)\s*:\s*/i, "")
    .replace(/^[#>*\-\s]+/, "")
    .replace(/[*_`"„“”'«»]/g, "")
    .replace(/[.!?:;,\s]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || text.length > 80 || text.split(" ").length > 12) return null;
  return text;
}
