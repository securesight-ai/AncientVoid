/** EPIC-P128 T128.5: Zeilenvergleich für den Editor. Gleiche Zeilen am Anfang und Ende fallen vorab weg. */

export interface DiffLine {
  kind: "same" | "add" | "del" | "gap";
  text: string;
}

/** Darüber wäre die Tabelle zu groß; der geänderte Block erscheint dann ganz als alt und neu. */
const MAX_CELLS = 4_000_000;
const CONTEXT = 3;

export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const same = (lines: string[]): DiffLine[] => lines.map((text) => ({ kind: "same", text }));
  return collapse([...same(a.slice(0, start)), ...middle(a.slice(start, endA), b.slice(start, endB)), ...same(a.slice(endA))]);
}

function middle(a: string[], b: string[]): DiffLine[] {
  const del = (text: string): DiffLine => ({ kind: "del", text });
  const add = (text: string): DiffLine => ({ kind: "add", text });
  if (a.length * b.length > MAX_CELLS) return [...a.map(del), ...b.map(add)];
  // Längste gemeinsame Teilfolge, von hinten aufgebaut.
  const width = b.length + 1;
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * width + j] = a[i] === b[j] ? table[(i + 1) * width + j + 1]! + 1 : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]! });
      i++;
      j++;
    } else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) out.push(del(a[i++]!));
    else out.push(add(b[j++]!));
  }
  return [...out, ...a.slice(i).map(del), ...b.slice(j).map(add)];
}

/** Lange unveränderte Strecken werden zu einer Lücke; ohne Änderung bleibt nichts übrig. */
function collapse(lines: DiffLine[]): DiffLine[] {
  const keep = new Uint8Array(lines.length);
  lines.forEach((line, i) => {
    if (line.kind !== "same") keep.fill(1, Math.max(0, i - CONTEXT), i + CONTEXT + 1);
  });
  if (!keep.includes(1)) return [];
  const out: DiffLine[] = [];
  lines.forEach((line, i) => {
    if (keep[i]) out.push(line);
    else if (out.at(-1)?.kind !== "gap") out.push({ kind: "gap", text: "" });
  });
  return out;
}

/** Einrückung nach der Mehrheit der Zeilen: `tab`, Zahl der Leerzeichen oder null ohne Einrückung. */
export function indentOf(text: string): "tab" | number | null {
  let tabs = 0;
  let spaces = 0;
  let smallest = 0;
  for (const line of text.split("\n")) {
    const lead = /^(\t| {2,8})\S/.exec(line)?.[1];
    if (lead === "\t") tabs++;
    else if (lead) {
      spaces++;
      smallest = smallest ? Math.min(smallest, lead.length) : lead.length;
    }
  }
  if (!tabs && !spaces) return null;
  return tabs > spaces ? "tab" : smallest;
}
