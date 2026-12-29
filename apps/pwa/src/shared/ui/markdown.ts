/**
 * BUG-0067: the Markdown agents write, as plain data. Rendering builds
 * Preact nodes from this tree — never innerHTML — so agent text cannot
 * become markup or script (PRD §8.5). Covers what agent answers use:
 * headings, paragraphs, lists, fenced code, tables, quotes, rules, and
 * strong/em/del/code/links inline. Anything else stays literal text.
 */
import { SHELL_COMMAND_MAX_CHARS } from "@ancientvoid/contracts";

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "strong" | "em" | "del"; children: Inline[] }
  | { kind: "link"; href: string; children: Inline[] }
  /**
   * EPIC-P92: relatives Linkziel oder In-App-Route (`#/…`) — kein Schema. Klickbar nur, wo ein
   * Kontext (die eigene Session) es auflöst; sonst bleibt der Quelltext stehen (`raw`).
   */
  | { kind: "link"; href: string; children: Inline[]; internal: true; raw: string }
  /**
   * Nutzerwunsch 2026-12-03: ein Dateipfad im Text — nackt oder in Backticks. Angezeigt wird `text`
   * (mit `./` und Zeilennummer), geöffnet wird `path`. Klickbar nur mit Kontext, sonst Text bzw. Code wie bisher.
   */
  | { kind: "file"; path: string; text: string; code: boolean }
  /**
   * BUG-0443: `![Alt](pfad)` — ein Bild. `src` bleibt der Quelltext (relativ, In-App-Route oder
   * http(s)); ob und wie geladen wird, entscheidet der Renderer mit Kontext. Ohne Kontext bleibt
   * der Quelltext stehen — ein Bild der eigenen Session wird nie als roher 404-Abruf gezeigt.
   */
  | { kind: "image"; alt: string; src: string };

interface ListItem {
  content: Inline[];
  children: Block[];
}

export type Block =
  | { kind: "heading"; level: number; content: Inline[] }
  | { kind: "paragraph"; lines: Inline[][] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: ListItem[] }
  | { kind: "table"; head: Inline[][]; rows: Inline[][][] }
  | { kind: "quote"; blocks: Block[] }
  | { kind: "rule" };

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+-]*)/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function isTableRow(line: string): boolean {
  return line.includes("|") && line.trim().length > 1;
}

function cells(line: string): string[] {
  let t = line.trim();
  if (t.startsWith("|")) t = t.slice(1);
  if (t.endsWith("|") && !t.endsWith("\\|")) t = t.slice(0, -1);
  return t.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
}

function startsBlock(line: string, next: string | undefined): boolean {
  return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || ITEM.test(line) || /^\s{0,3}>/.test(line) || (isTableRow(line) && next !== undefined && TABLE_SEP.test(next));
}

export function parseMarkdown(source: string): Block[] {
  return parseLines(source.replace(/\r\n?/g, "\n").split("\n"));
}

function parseLines(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1]!;
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trimStart().startsWith(marker)) body.push(lines[i++]!);
      i++; // closing fence (or past the end: an unclosed block runs to the end)
      blocks.push({ kind: "code", lang: fence[2] ?? "", text: body.join("\n") });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1]!.length, content: parseInline(heading[2]!) });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ kind: "rule" });
      i++;
      continue;
    }
    if (/^\s{0,3}>/.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i]!)) inner.push(lines[i++]!.replace(/^\s{0,3}>\s?/, ""));
      blocks.push({ kind: "quote", blocks: parseLines(inner) });
      continue;
    }
    if (isTableRow(line) && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]!)) {
      const head = cells(line).map((c) => parseInline(c));
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && isTableRow(lines[i]!) && lines[i]!.trim()) rows.push(cells(lines[i++]!).map((c) => parseInline(c)));
      blocks.push({ kind: "table", head, rows });
      continue;
    }
    if (ITEM.test(line)) {
      const [list, next] = parseList(lines, i);
      blocks.push(list);
      i = next;
      continue;
    }
    const para: Inline[][] = [];
    while (i < lines.length && lines[i]!.trim() && !(para.length > 0 && startsBlock(lines[i]!, lines[i + 1]))) {
      para.push(parseInline(lines[i]!.trim()));
      i++;
    }
    blocks.push({ kind: "paragraph", lines: para });
  }
  return blocks;
}

function parseList(lines: string[], from: number): [Block, number] {
  const first = ITEM.exec(lines[from]!)!;
  const indent = first[1]!.length;
  const ordered = /\d/.test(first[2]!);
  const items: ListItem[] = [];
  let i = from;
  while (i < lines.length) {
    const m = ITEM.exec(lines[i]!);
    if (!m || m[1]!.length !== indent || /\d/.test(m[2]!) !== ordered) break;
    const text = [m[3]!];
    const nested: string[] = [];
    i++;
    // Continuation: deeper-indented lines belong to this item; a blank
    // line followed by a deeper line too.
    while (i < lines.length) {
      const l = lines[i]!;
      const deeper = l.trim() !== "" && l.length - l.trimStart().length > indent;
      if (deeper) {
        if (nested.length === 0 && !ITEM.test(l)) text.push(l.trim());
        else nested.push(l);
        i++;
      } else if (!l.trim() && i + 1 < lines.length && lines[i + 1]!.length - lines[i + 1]!.trimStart().length > indent && lines[i + 1]!.trim()) {
        nested.push("");
        i++;
      } else break;
    }
    items.push({ content: parseInline(text.join(" ")), children: nested.length ? parseLines(dedent(nested)) : [] });
    while (i < lines.length && !lines[i]!.trim() && i + 1 < lines.length && ITEM.test(lines[i + 1]!) && ITEM.exec(lines[i + 1]!)![1]!.length === indent) i++;
  }
  return [{ kind: "list", ordered, start: ordered ? Number.parseInt(first[2]!, 10) : 1, items }, i];
}

function dedent(lines: string[]): string[] {
  const widths = lines.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length);
  const cut = widths.length ? Math.min(...widths) : 0;
  return lines.map((l) => l.slice(Math.min(cut, l.length - l.trimStart().length)));
}

const SAFE_HREF = /^(https?:\/\/|mailto:)/i;

/** Ohne Schema, ohne `//`, ohne Sprung nach oben; ein Pfad hat einen Schrägstrich oder eine Endung, eine Route beginnt mit `#/`. */
export function isInternalHref(href: string): boolean {
  if (SAFE_HREF.test(href) || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//") || href.includes("\\") || href.includes("\0")) return false;
  const path = href.split("#")[0] ?? "";
  if (path.split("/").includes("..")) return false;
  if (href.startsWith("#")) return href.startsWith("#/");
  if (path.startsWith("/") || path === "") return false;
  return path.includes("/") || /\.[A-Za-z0-9]{1,8}$/.test(path);
}

/**
 * EPIC-P92: Das Linkziel als Pfad **innerhalb der eigenen Session** — ein relativer Pfad oder
 * die Datei-Route dieser Session (`#/sessions/<id>/datei/<p>` bzw. `#/hosts/<h>/sessions/<id>/…`).
 * Alles andere (andere Session, fremder Host, Schema, `..`) ist `null`: was der Hub nicht
 * ausliefern darf, wird nicht zum Versprechen.
 */
export function sessionFileTarget(href: string, session: { sessionId: string }): string | null {
  if (!isInternalHref(href)) return null;
  const dec = (s: string): string | null => {
    try {
      return decodeURIComponent(s);
    } catch {
      return null;
    }
  };
  if (!href.startsWith("#")) {
    const path = dec(href.split("#")[0] ?? "");
    return path && !path.startsWith("/") && !path.split("/").includes("..") ? path : null;
  }
  const route = /^#\/(?:hosts\/[^/]+\/)?sessions\/([^/]+)\/datei\/(.+)$/.exec(href);
  if (!route) return null;
  const id = dec(route[1]!);
  if (id !== session.sessionId) return null;
  const path = route[2]!.split("/").map(dec);
  return path.every(Boolean) && !path.includes("..") ? path.join("/") : null;
}

/**
 * BUG-0443: das Ziel als Anhang **dieser** Session (`#/sessions/<id>/anhang/<attachmentId>`).
 * So zeigt ein Bild, das der Hub aus einer freigegebenen Wurzel gesichert hat, sich im Chat.
 */
export function sessionAttachmentTarget(href: string, session: { sessionId: string }): string | null {
  if (!isInternalHref(href)) return null;
  const route = /^#\/(?:hosts\/[^/]+\/)?sessions\/([^/]+)\/anhang\/([^/]+)$/.exec(href);
  if (!route) return null;
  let id: string;
  try {
    id = decodeURIComponent(route[2]!);
  } catch {
    return null;
  }
  if (decodeURIComponent(route[1]!) !== session.sessionId) return null;
  return /^[A-Za-z0-9_-]{8,128}$/.test(id) ? id : null;
}

/**
 * Ein Stück eines relativen Pfads (Verzeichnis oder Name vor der Endung): beginnt mit Buchstabe, Ziffer,
 * `_`, `+`, `-` oder Punkt (`.github`); endet nie auf einem Punkt — „z.B./d.h.“ und „e.g./i.e.“ bleiben Prosa.
 */
const STUECK = String.raw`\.?[\p{L}\p{N}_+-](?:[\p{L}\p{N}_.+-]*[\p{L}\p{N}_+-])?`;
/**
 * Dateipfad im Text (Nutzerwunsch 2026-12-03): relativ zum Arbeitsordner, mindestens ein Verzeichnis, Name
 * mit Endung (beginnt mit einem Buchstaben, höchstens 12 Zeichen; `.gitignore` ohne Namen davor). Nie begonnen
 * mitten in einem Wort, einer URL, einem absoluten, `~`-, `$`- oder `host:`-Pfad, nie mit einer Domain am Anfang
 * (`github.com/…`) — was der Hub nicht ausliefert, wird kein Link.
 */
const PFAD = String.raw`(?:${STUECK}\/)+(?:${STUECK})?\.[A-Za-z]\w{0,11}`;
const KEINE_DOMAIN = String.raw`(?![\p{L}\p{N}_+-]+(?:\/[\p{L}\p{N}_+-]+)?(?:\.[\p{L}]{2,})+\/)`;
const PFAD_IM_TEXT = new RegExp(String.raw`(?<![\p{L}\p{N}_@~$:/.\-])(?:\./)?${KEINE_DOMAIN}(${PFAD})(?![\p{L}\p{N}_/\\])`, "gu");
/** Ein Code-Span ist ein Pfad, wenn er ganz einer ist; `:Zeile[:Spalte]` darf folgen und gehört nur zur Anzeige. */
const PFAD_IM_CODE = new RegExp(String.raw`^(?:\./)?${KEINE_DOMAIN}(${PFAD})(?::\d+(?::\d+)?)?$`, "u");

// Order matters: code spans first, so nothing inside them is parsed. Ein Linkziel mit Leerzeichen gilt nur als Datei mit Endung
// („Bericht neu.pdf“): So schreiben es Modelle, und sonst stünde nur der Quelltext da.
const INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*(?=\S)([\s\S]*?\S)\*\*|__(?=\S)([\s\S]*?\S)__(?![\w])|~~(?=\S)([\s\S]*?\S)~~|(?<![\w*])\*(?=[^\s*])([^*]*?[^\s*])\*(?![\w*])|(?<![\w])_(?=\S)([^_]*?\S)_(?![\w])|!?\[([^\]\n]*)\]\(([^)\s]+|[^)\s<>":#][^)<>":#\n]*\.[A-Za-z0-9]{1,8})\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"\]])/g;

/** `pfade` aus heißt: im Label eines Links — dort entsteht kein Anker im Anker. */
export function parseInline(text: string, pfade = true): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  const push = (node: Inline) => {
    const prev = out[out.length - 1];
    if (node.kind === "text" && prev?.kind === "text") prev.text += node.text;
    else out.push(node);
  };
  /** Text zwischen den Inline-Treffern — genannte Pfade werden Datei-Knoten. */
  const prosa = (abschnitt: string) => {
    let bis = 0;
    for (const m of pfade ? abschnitt.matchAll(PFAD_IM_TEXT) : []) {
      if (m.index > bis) push({ kind: "text", text: abschnitt.slice(bis, m.index) });
      bis = m.index + m[0].length;
      push({ kind: "file", path: m[1]!, text: m[0], code: false });
    }
    if (bis < abschnitt.length) push({ kind: "text", text: abschnitt.slice(bis) });
  };
  for (const m of text.matchAll(INLINE)) {
    const at = m.index;
    if (at > last) prosa(text.slice(last, at));
    last = at + m[0].length;
    if (m[1] !== undefined) {
      const inhalt = m[2]!.replace(/^ (.*) $/, "$1");
      const alsPfad = pfade ? PFAD_IM_CODE.exec(inhalt) : null;
      push(alsPfad ? { kind: "file", path: alsPfad[1]!, text: inhalt, code: true } : { kind: "code", text: inhalt });
    } else if (m[3] !== undefined || m[4] !== undefined) push({ kind: "strong", children: parseInline((m[3] ?? m[4])!, pfade) });
    else if (m[5] !== undefined) push({ kind: "del", children: parseInline(m[5], pfade) });
    else if (m[6] !== undefined || m[7] !== undefined) push({ kind: "em", children: parseInline((m[6] ?? m[7])!, pfade) });
    else if (m[8] !== undefined && m[0].startsWith("!")) {
      // BUG-0443: Bild — das `!` gehört zum Treffer. Ohne `!` bleibt es ein normaler Link.
      push({ kind: "image", alt: m[8], src: m[9]! });
    }
    else if (m[8] !== undefined && m[8] !== "") {
      if (SAFE_HREF.test(m[9]!)) push({ kind: "link", href: m[9]!, children: parseInline(m[8], false) });
      else if (isInternalHref(m[9]!)) push({ kind: "link", href: m[9]!, children: parseInline(m[8], false), internal: true, raw: m[0] });
      else push({ kind: "text", text: m[0] });
    } else if (m[10] !== undefined) push({ kind: "link", href: m[10], children: [{ kind: "text", text: m[10] }] });
    else push({ kind: "text", text: m[0] });
  }
  if (last < text.length) prosa(text.slice(last));
  return out;
}

const SHELL_LANG: Record<string, true> = { bash: true, sh: true, shell: true, zsh: true };

/**
 * EPIC-P126 (ADR-0168): der Befehl, den „Übernehmen“ aus einem Code-Block einer Antwort holt —
 * oder null, wenn der Block keiner ist. Shell-Sprachen sind Befehle, „console“ ohne die
 * Eingabeaufforderung `$ `, und eine einzelne Zeile ohne Sprachangabe. Mehrzeiliger Text ohne
 * Angabe und jede andere Sprache (Programmcode, Ausgabe, Daten) bleiben, was sie sind.
 */
export function takeableCommand(block: { lang: string; text: string }): string | null {
  const lang = block.lang.toLowerCase();
  let text = block.text.trim();
  if (lang === "console") text = text.replace(/^(?:\$ |> )/gm, "").trim();
  else if (!SHELL_LANG[lang]) {
    if (lang !== "" || text.includes("\n")) return null;
    text = text.replace(/^\$ /, "");
  }
  if (!text || text.length > SHELL_COMMAND_MAX_CHARS) return null;
  return text;
}
