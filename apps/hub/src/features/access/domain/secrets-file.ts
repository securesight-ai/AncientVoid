const LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;

/** `NAME=value` lines; quotes around the whole value are not part of it. */
export function parseSecrets(text: string): { entries: Map<string, string>; badLines: number[] } {
  const entries = new Map<string, string>();
  const badLines: number[] = [];
  text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((line, index) => {
    if (!line.trim() || line.trimStart().startsWith("#")) return;
    const match = LINE.exec(line);
    if (!match) {
      badLines.push(index + 1);
      return;
    }
    const raw = match[2]!.trim();
    const quoted = raw.length >= 2 && (raw[0] === '"' || raw[0] === "'") && raw.endsWith(raw[0]);
    entries.set(match[1]!, quoted ? raw.slice(1, -1) : raw);
  });
  return { entries, badLines };
}
