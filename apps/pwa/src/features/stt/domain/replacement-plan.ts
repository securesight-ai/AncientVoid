/**
 * ADR-0092: ein neu erkannter Diktattext darf den alten nur dann ersetzen, wenn der
 * alte unveraendert im Feld steht. Sonst hat der Mensch seitdem von Hand gearbeitet —
 * dann wird angehaengt, nicht ueberschrieben.
 */
export function replacementPlan(value: string, oldText: string, newText: string): { mode: "replace" | "append"; value: string } {
  const alt = oldText.trim();
  const feld = value.trim();
  if (alt && feld === alt) return { mode: "replace", value: newText };
  if (!value) return { mode: "append", value: newText };
  const luecke = /\s$/.test(value) || /^\s/.test(newText) ? "" : " ";
  return { mode: "append", value: `${value}${luecke}${newText}` };
}
