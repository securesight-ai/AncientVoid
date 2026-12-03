import type { ComponentDescriptor, RankContext } from "@ancientvoid/contracts";

const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9äöüß]+/).filter((w) => w.length > 1);

/**
 * Ranking über den Quellen (ADR-0145 Nr. 4): reine Funktion, deterministisch (bei Gleichstand nach Name).
 * Punkte: Name > Titel/Tags > Beschreibung; Framework-Treffer, bereits gewählte Komponente, Stichwort-Treffer.
 */
export function scoreComponent(c: ComponentDescriptor, text: string, ctx: Partial<RankContext> = {}): number {
  const q = words(text);
  const name = c.ref.name.toLowerCase();
  const title = c.title.toLowerCase();
  const desc = c.description.toLowerCase();
  const tags = c.tags.map((t) => t.toLowerCase());
  let s = 0;
  for (const w of q) {
    if (name === w || name.endsWith(`/${w}`)) s += 10;
    else if (name.includes(w)) s += 6;
    if (title.includes(w)) s += 4;
    if (tags.includes(w)) s += 4;
    if (desc.includes(w)) s += 2;
  }
  if (ctx.framework && c.framework === ctx.framework) s += 3;
  if (ctx.chosen?.includes(`${c.ref.source}:${c.ref.name}`)) s += 5;
  for (const k of ctx.keywords ?? []) if (tags.includes(k.toLowerCase()) || desc.includes(k.toLowerCase())) s += 1;
  return s;
}

export function rankComponents(list: readonly ComponentDescriptor[], text: string, ctx: Partial<RankContext> = {}): ComponentDescriptor[] {
  const scored = list.map((c) => ({ c, s: scoreComponent(c, text, ctx) }));
  const wanted = words(text).length > 0;
  return scored
    .filter((x) => !wanted || x.s > 0)
    .sort((a, b) => b.s - a.s || `${a.c.ref.source}:${a.c.ref.name}`.localeCompare(`${b.c.ref.source}:${b.c.ref.name}`))
    .map((x) => x.c);
}
