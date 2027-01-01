/**
 * ADR-0201: erkennt am Werkzeugaufruf, dass ein Agent Programmcode ändert, und am Text, dass ein Plan dasteht.
 * Agenten schreiben meist über die Shell (sim/P0094: 24.586 Shell-Aufrufe gegen 2.160 mit einem Datei-Werkzeug), deshalb zählen auch
 * Umleitungen und Ähnliches. Große Aufrufe kommen gekürzt an (K5), dann steht ihr Anfang als Text in `preview`. Ein Fehlalarm
 * kostet eine Erinnerung, ein Übersehen auch nicht mehr als heute.
 */
const CODE = String.raw`\.(?:[cm]?[jt]sx?|py|sh|bash|zsh|fish|rs|go|java|kt|swift|c|h|cc|cpp|hpp|cs|rb|php|sql|css|scss|html|vue|svelte)\b`;
const PATH = String.raw`(?!\/(?:tmp|dev|var\/tmp)\/)[^\s"'\\|;&<>()]+`;
const EDIT_TOOL = /^(?:multi|notebook)?(?:edit|write)$|^(?:apply_patch|str_replace\w*|create_file|write_file|edit_file)$/i;
const EDITED_FILE = new RegExp(String.raw`\\?"(?:file_?path|path|notebook_path)\\?"\s*:\s*\\?"${PATH}${CODE}`, "i");
const PATCHED_FILE = new RegExp(String.raw`\*\*\* (?:Add|Update|Delete) File: ${PATH}${CODE}`, "i");
const SHELL_WRITES = [
  new RegExp(String.raw`(?:>>?|\btee\s+(?:-a\s+)?)\s*[\\"']*${PATH}${CODE}`, "i"),
  new RegExp(String.raw`\bsed\s+(?:-\w+\s+)*-i[^|;&]*\s[\\"']*${PATH}${CODE}`, "i"),
  /\bgit\s+apply\b(?!\s+--(?:check|stat))/,
  /\.write_text\(|\bwriteFileSync\(/,
];

export function changesCode(payload: Record<string, unknown>): boolean {
  const text = typeof payload.preview === "string" ? payload.preview : JSON.stringify(payload);
  const name = typeof payload.name === "string" ? payload.name : (/"name"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? "");
  if (EDIT_TOOL.test(name)) return EDITED_FILE.test(text) || PATCHED_FILE.test(text);
  return /"command"\s*:/.test(text) && SHELL_WRITES.some((write) => write.test(text));
}

/** Der Plan nach `plan-vor-code` nennt mindestens Ziel und Nachweis, im Chat in Alltagssprache und mit Fettschrift. */
export const showsPlan = (text: string): boolean => /\b(?:Ziel|Goal)\b\W{0,4}:/i.test(text) && /\b(?:Nachweis|Proof|Verification)\b\W{0,4}:/i.test(text);
