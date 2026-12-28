/** Der Ausschnitt von xterms Puffer, den das Auslesen braucht. */
export interface BufferLike {
  readonly length: number;
  getLine(y: number): { readonly isWrapped: boolean; translateToString(trimRight?: boolean): string } | undefined;
}

/** EPIC-P128 T128.4: Verlauf als Text. Vom Terminal umbrochene Zeilen werden wieder eine, leere am Ende fallen weg. */
export function bufferText(buffer: BufferLike): string {
  const out: string[] = [];
  for (let y = 0; y < buffer.length; y++) {
    const line = buffer.getLine(y);
    if (!line) continue;
    // Geht die Zeile weiter, gehören Leerzeichen am Rand zum Inhalt.
    const text = line.translateToString(!buffer.getLine(y + 1)?.isWrapped);
    if (line.isWrapped && out.length) out[out.length - 1] += text;
    else out.push(text);
  }
  while (out.length && out[out.length - 1]!.trim() === "") out.pop();
  return out.join("\n");
}
