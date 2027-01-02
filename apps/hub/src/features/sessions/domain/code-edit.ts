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
/** Schreibzugriffe der Shell; `from` begrenzt, womit ein Ziel beginnen darf. */
const shellWrites = (from: string): RegExp[] => [
  new RegExp(String.raw`(?:>>?|\btee\s+(?:-a\s+)?)\s*[\\"']*${from}${PATH}${CODE}`, "i"),
  new RegExp(String.raw`\bsed\s+(?:-\w+\s+)*-i[^|;&\n]*\s[\\"']*${from}${PATH}${CODE}`, "i"),
];
const ANYWHERE = shellWrites("");
/** Wer nur in `/tmp/…` arbeitet, schreibt mit relativem Ziel eine Wegwerf-Probe (sim/P0096). */
const ABSOLUTE = shellWrites(String.raw`(?=[\/~$])`);
const APPLY = /\bgit\s+apply\b(?!\s+--(?:check|stat))/;
const SCRIPTED = /\.write_text\(|\bwriteFileSync\(/;
const NAMED_CODE = new RegExp(String.raw`["'\x60]${PATH}${CODE}`, "i");
const CD = /(?:^|[\s;&|("'`])cd\s+[\\"']*([^\s"'\\;&|)]+)/g;
/** Jedes Ziel gehört zum letzten `cd` davor (BUG-0531). Ein relatives `cd` bleibt, wo es ist. */
function writesCode(text: string): boolean {
  let scratch = false;
  let from = 0;
  for (const match of text.matchAll(CD)) {
    if ((scratch ? ABSOLUTE : ANYWHERE).some((write) => write.test(text.slice(from, match.index)))) return true;
    if (/^[/~$]/.test(match[1]!)) scratch = /^\/(?:var\/)?tmp(?:\/|$)/.test(match[1]!);
    from = match.index + match[0].length;
  }
  return (scratch ? ABSOLUTE : ANYWHERE).some((write) => write.test(text.slice(from)));
}

/** Der Aufruf als Text; gekürzte Aufrufe bringen ihren Anfang schon als Text mit. */
export const callText = (payload: Record<string, unknown>): string => (typeof payload.preview === "string" ? payload.preview : JSON.stringify(payload));

export function changesCode(payload: Record<string, unknown>): boolean {
  const text = callText(payload);
  const name = typeof payload.name === "string" ? payload.name : (/"name"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? "");
  if (EDIT_TOOL.test(name)) return EDITED_FILE.test(text) || PATCHED_FILE.test(text);
  if (!/"command"\s*:/.test(text)) return false;
  return writesCode(text.replace(/(?<!\\)\\n/g, "\n")) || APPLY.test(text) || (SCRIPTED.test(text) && NAMED_CODE.test(text));
}

/** Der Plan nach `plan-vor-code` nennt mindestens Ziel und Nachweis, im Chat in Alltagssprache und mit Fettschrift. */
export const showsPlan = (text: string): boolean => /\b(?:Ziel|Goal)\b\W{0,4}:/i.test(text) && /\b(?:Nachweis|Proof|Verification)\b\W{0,4}:/i.test(text);
