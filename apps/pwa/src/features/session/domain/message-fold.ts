/** Wann eine Nachricht zugeklappt steht und was die Vorschau zeigt. Rein — auf/zu wählt die Ansicht. */

const PREVIEW_CHARS = 280;
const PREVIEW_LINES = 5;
/** Erst falten, wenn sich etwas verbirgt: für einen Rest von wenigen Wörtern lohnt kein Knopf. */
const SPARE_CHARS = 80;

/** Endet der Text mit einer Frage? Auszeichnung und Anführungszeichen am Ende zählen nicht. */
export function endsWithQuestion(text: string): boolean {
  return /\?[\s*_~`"'“”’»)\]]*$/.test(text);
}

/** Steht irgendwo eine Frage — außerhalb von Code und Adressen? */
function containsQuestion(text: string): boolean {
  const prose = text.replace(/```[\s\S]*?(```|$)/g, " ").replace(/`[^`\n]*`/g, " ").replace(/\bhttps?:\/\/\S+/g, " ");
  return /\?(?=[\s*_~"'“”’»)\]]|$)/.test(prose);
}

/** Markdown-Zeichen, die in der Vorschau nur stören. Der Wortlaut bleibt. */
function plain(line: string): string {
  return line
    .replace(/^\s*#{1,6}\s+/, "")
    .replace(/^\s*>\s?/, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .trimEnd();
}

function previewOf(text: string): string {
  const lines = text
    .split("\n")
    .filter((line) => line.trim() !== "" && !/^\s*(```|\|?[\s:|-]+\|?\s*$)/.test(line))
    .slice(0, PREVIEW_LINES)
    .map(plain);
  const joined = lines.join("\n");
  if (joined.length <= PREVIEW_CHARS) return `${joined} …`;
  const cut = joined.slice(0, PREVIEW_CHARS);
  const word = cut.lastIndexOf(" ");
  return `${cut.slice(0, word > PREVIEW_CHARS / 2 ? word : PREVIEW_CHARS)} …`;
}

/**
 * Die Vorschau einer langen Nachricht; `null`, wenn sie nie gefaltet wird: weil sie kurz ist oder weil
 * sie den Nutzer etwas fragt. In der jüngsten Antwort genügt eine Frage mitten im Text — hinter ihr
 * steht oft noch ein Satz, und in der Vorschau fehlte sie.
 */
export function foldedPreview(text: string, from: "user" | "agent", latest: boolean): string | null {
  const lines = text.split("\n").filter((line) => line.trim() !== "").length;
  if (text.trim().length <= PREVIEW_CHARS + SPARE_CHARS && lines <= PREVIEW_LINES + 1) return null;
  if (from === "agent" && (endsWithQuestion(text) || (latest && containsQuestion(text)))) return null;
  return previewOf(text);
}
