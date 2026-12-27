/** Nur explizite Modellfamilien aus dem angebotenen Katalog. Keine automatische Providerwahl. */
export function modelRole(id: string): "plan" | "code" | "control" | null {
  const name = id.split("/").at(-1) ?? "";
  if (/^deepseek(?:[-_.:]|$)/i.test(name)) return "plan";
  if (/^qwen[-_.]?3[._-]8[-_.]flash(?:[-_.:]|$)/i.test(name)) return "code";
  if (/^muse[-_.]glimmer(?:[-_.:]|$)/i.test(name)) return "control";
  return null;
}
