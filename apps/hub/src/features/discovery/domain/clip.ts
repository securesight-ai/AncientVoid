/** One line of whitespace-collapsed text, cut at `max` characters; null when empty. */
export function clip(text: string, max: number): string | null {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return null;
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
