/**
 * Kleiner statischer Leser für Entwurfs-HTML (T99.10). Kein Parser: Die Gate-Regeln brauchen nur Tags,
 * Attribute, Textinhalt und CSS-Blöcke. Unbekanntes bleibt lesbar, wird nie verworfen.
 */

export interface Tag {
  name: string;
  attrs: Record<string, string>;
  /** Roher Starttag-Text (für Fundstellen). */
  raw: string;
  index: number;
}

interface CssBlock {
  selector: string;
  body: string;
  decls: Record<string, string>;
}

export interface Scan {
  html: string;
  tags: Tag[];
  /** Alle `<style>`-Inhalte hintereinander. */
  css: string;
  blocks: CssBlock[];
  /** Sichtbarer Text ohne Skripte, Styles und ohne `data-ph`-Platzhalter. */
  text: string;
  /** Sichtbarer Text einschließlich Platzhaltern. */
  allText: string;
}

const TAG_RE = /<([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g;
const ATTR_RE = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

function parseAttrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of src.matchAll(ATTR_RE)) out[m[1]!.toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return out;
}

function parseDecls(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of body.split(";")) {
    const i = part.indexOf(":");
    if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  }
  return out;
}

export function scan(html: string): Scan {
  const tags: Tag[] = [];
  for (const m of html.matchAll(TAG_RE)) {
    tags.push({ name: m[1]!.toLowerCase(), attrs: parseAttrs(m[2] ?? ""), raw: m[0], index: m.index ?? 0 });
  }
  let css = "";
  for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) css += `${m[1]}\n`;
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks: CssBlock[] = [];
  for (const m of flat.matchAll(/([^{}@][^{}]*)\{([^{}]*)\}/g)) {
    blocks.push({ selector: m[1]!.trim(), body: m[2]!, decls: parseDecls(m[2]!) });
  }
  const noCode = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const toText = (s: string): string => s.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const noPh = noCode.replace(/<([a-zA-Z][\w-]*)\b[^>]*\bdata-ph\b[^>]*>[\s\S]*?<\/\1>/g, " ");
  return { html, tags, css: flat, blocks, text: toText(noPh), allText: toText(noCode) };
}

/** Inhalt eines Elements ab Starttag (einfach, nicht verschachtelt gleicher Name): nützlich für Button/Link. */
export function innerText(html: string, tag: Tag): string {
  const rest = html.slice(tag.index + tag.raw.length);
  const end = rest.search(new RegExp(`</${tag.name}\\s*>`, "i"));
  const inner = end < 0 ? "" : rest.slice(0, end);
  return inner.replace(/<img[^>]*\balt\s*=\s*"([^"]*)"[^>]*>/gi, " $1 ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function excerpt(s: string, n = 90): string {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
}

// --- Farbe (WCAG 2.x) ---

export function parseColor(v: string): [number, number, number] | undefined {
  const s = v.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (hex) {
    const h = hex[1]!.length === 3 ? [...hex[1]!].map((c) => c + c).join("") : hex[1]!;
    return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  if (s === "white") return [255, 255, 255];
  if (s === "black") return [0, 0, 0];
  return undefined;
}

function lin(c: number): number {
  const x = c / 255;
  return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

export function contrast(a: [number, number, number], b: [number, number, number]): number {
  const l = (c: [number, number, number]): number => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const [hi, lo] = l(a) >= l(b) ? [l(a), l(b)] : [l(b), l(a)];
  return (hi + 0.05) / (lo + 0.05);
}
