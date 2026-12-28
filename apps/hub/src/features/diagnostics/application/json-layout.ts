/** Zeichenkette, Klammer/Trennzeichen oder sonstiger Wert — gilt nur für Text, den JSON.parse angenommen hat. */
const TOKEN = /"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g;
const LINE_WIDTH = 100;

/** Einrückung der Datei; ohne Vorbild zwei Leerzeichen. */
export function jsonIndent(text: string): string {
  const first = /^([ \t]+)\S/m.exec(text)?.[1];
  if (!first) return "  ";
  return first.startsWith("\t") ? "\t" : " ".repeat(Math.min(first.length, 8));
}

/**
 * Ordnet gültiges JSON neu an. Arbeitet auf den Zeichen statt auf Werten: große Zahlen, Schreibweisen,
 * Reihenfolge und doppelte Schlüssel bleiben, wie sie sind. Was in einer Zeile stand und hineinpasst, bleibt dort.
 * `null`: Das Ergebnis würde größer als `maxLength`.
 */
export function layoutJson(text: string, indent: string, maxLength: number): string | null {
  const tokens = [...text.matchAll(TOKEN)].map((m) => ({ raw: m[0], at: m.index }));
  const closer = new Map<number, number>();
  const open: number[] = [];
  tokens.forEach(({ raw }, i) => {
    if (raw === "{" || raw === "[") open.push(i);
    else if (raw === "}" || raw === "]") closer.set(open.pop()!, i);
  });

  const inline = (from: number, to: number) => {
    let line = "";
    for (let i = from; i <= to; i++) {
      const { raw } = tokens[i]!;
      const empty = tokens[i - 1]?.raw === "{" && i > from;
      if (raw === "{") line += closer.get(i) === i + 1 ? "{" : "{ ";
      else if (raw === "}") line += empty ? "}" : " }";
      else line += raw === "," || raw === ":" ? `${raw} ` : raw;
    }
    return line;
  };

  let out = "";
  let depth = 0;
  let lineStart = 0;
  const newline = () => {
    out += `\n${indent.repeat(depth)}`;
    lineStart = out.length - indent.length * depth;
  };
  for (let i = 0; i < tokens.length; i++) {
    const { raw, at } = tokens[i]!;
    const end = closer.get(i);
    if (end !== undefined) {
      const source = text.slice(at, tokens[end]!.at + 1);
      const short = end === i + 1 || (source.length <= LINE_WIDTH && !source.includes("\n")) ? inline(i, end) : null;
      if (short !== null && (end === i + 1 || out.length - lineStart + short.length <= LINE_WIDTH)) {
        out += short;
        i = end;
        continue;
      }
      out += raw;
      depth++;
      newline();
    } else if (raw === "}" || raw === "]") {
      depth--;
      newline();
      out += raw;
    } else if (raw === ",") {
      out += raw;
      newline();
    } else {
      out += raw === ":" ? ": " : raw;
    }
    if (out.length > maxLength) return null;
  }
  return text.endsWith("\n") ? `${out}\n` : out;
}
