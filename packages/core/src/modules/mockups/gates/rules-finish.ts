import { excerpt } from "./scan.ts";
import type { GateRule } from "./types.ts";
import { parseStyle } from "./rules-floor.ts";

export const FINISH_RULES: GateRule[] = [
  {
    id: "finish.inline-style",
    tier: "finish",
    title: "Viele Inline-Stile",
    why: "Mehr als 25 style-Attribute machen den Entwurf schwer änderbar; Werte gehören in Klassen oder Tokens.",
    bad: `${'<i style="color:red"></i>'.repeat(26)}`,
    good: `<i style="color:red"></i>`,
    check: (s) => (s.tags.filter((t) => "style" in t.attrs).length > 25 ? [{ message: "Mehr als 25 style-Attribute." }] : []),
  },
  {
    id: "finish.hardcoded-colors",
    tier: "finish",
    title: "Farben ohne Variablen",
    why: "Acht und mehr feste Farbwerte ohne var(--…) umgehen die Richtung (DESIGN.md).",
    bad: `<style>a{color:#111}b{color:#222}i{color:#333}u{color:#444}s{color:#555}p{color:#666}q{color:#777}em{color:#888}</style>`,
    good: `<style>:root{--c:#111}a{color:var(--c)}</style>`,
    check: (s) => ((s.css.match(/#[0-9a-f]{3,6}\b/gi) ?? []).length >= 8 && !/var\(--/.test(s.css) ? [{ message: "Viele feste Farben, keine Variable." }] : []),
  },
  {
    id: "finish.duplicate-id",
    tier: "finish",
    title: "Doppelte id",
    why: "Doppelte ids brechen Labels und Anker.",
    bad: `<i id="a"></i><b id="a"></b>`,
    good: `<i id="a"></i><b id="b"></b>`,
    check: (s) => {
      const seen = new Set<string>();
      const hits = [];
      for (const t of s.tags) {
        const id = t.attrs["id"];
        if (!id) continue;
        if (seen.has(id)) hits.push({ message: `id „${id}“ doppelt.`, at: excerpt(t.raw) });
        seen.add(id);
      }
      return hits;
    },
  },
  {
    id: "finish.generic-title",
    tier: "finish",
    title: "Platzhalter-Titel",
    why: "„Document“ oder „Untitled“ sagt dem Prüfer nichts.",
    bad: `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Untitled</title></head><body><main><h1>A</h1></main></body></html>`,
    good: `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Start — Entwurf</title></head><body><main><h1>A</h1></main></body></html>`,
    check: (s) => (/<title[^>]*>\s*(document|untitled|unbenannt|titel|title)\s*<\/title>/i.test(s.html) ? [{ message: "Generischer Titel." }] : []),
  },
  {
    id: "finish.off-grid-spacing",
    tier: "finish",
    title: "Abstände abseits der 4-px-Stufen",
    why: "Fünf und mehr Abstände, die nicht durch 4 teilbar sind, deuten auf Augenmaß statt Raster hin.",
    bad: `<style>a{margin:5px}b{padding:7px}i{margin:9px}u{padding:13px}s{gap:15px}</style>`,
    good: `<style>a{margin:8px}b{padding:12px}</style>`,
    check: (s) => {
      const odd = [...s.css.matchAll(/(?:margin|padding|gap)[\w-]*\s*:\s*([^;}]+)/gi)].flatMap((m) => [...m[1]!.matchAll(/(\d+)px/g)].map((x) => Number(x[1]))).filter((n) => n > 0 && n % 4 !== 0 && n !== 1 && n !== 2);
      return odd.length >= 5 ? [{ message: `${odd.length} Abstandswerte abseits des 4-px-Rasters.` }] : [];
    },
  },
  {
    id: "finish.radius-variety",
    tier: "finish",
    title: "Viele Eckradien",
    why: "Mehr als drei verschiedene Radien zerfasern die Form.",
    bad: `<style>a{border-radius:2px}b{border-radius:5px}i{border-radius:9px}u{border-radius:14px}</style>`,
    good: `<style>a{border-radius:8px}b{border-radius:8px}</style>`,
    check: (s) => (new Set([...s.css.matchAll(/border-radius\s*:\s*([^;}]+)/gi)].map((m) => m[1]!.trim())).size > 3 ? [{ message: "Mehr als drei Eckradien." }] : []),
  },
  {
    id: "finish.shadow-heavy",
    tier: "finish",
    title: "Schatten überall",
    why: "Mehr als vier Schattendefinitionen nehmen ihnen die Aussagekraft.",
    bad: `<style>a{box-shadow:0 1px 2px red}b{box-shadow:0 2px 3px red}i{box-shadow:0 3px 4px red}u{box-shadow:0 4px 5px red}s{box-shadow:0 5px 6px red}</style>`,
    good: `<style>a{box-shadow:0 1px 2px red}</style>`,
    check: (s) => ((s.css.match(/box-shadow\s*:/gi) ?? []).length > 4 ? [{ message: "Mehr als vier box-shadow." }] : []),
  },
  {
    id: "finish.z-index",
    tier: "finish",
    title: "Hoher z-index",
    why: "Werte über 100 sind ein Wettrüsten; eine kleine Ebenenskala genügt.",
    bad: `<style>a{z-index:9999}</style>`,
    good: `<style>a{z-index:10}</style>`,
    check: (s) => ([...s.css.matchAll(/z-index\s*:\s*(\d+)/gi)].some((m) => Number(m[1]) > 100) ? [{ message: "z-index über 100." }] : []),
  },
  {
    id: "finish.weight-variety",
    tier: "finish",
    title: "Viele Schriftschnitte",
    why: "Mehr als vier font-weight-Werte lassen die Hierarchie verschwimmen.",
    bad: `<style>a{font-weight:100}b{font-weight:300}i{font-weight:500}u{font-weight:700}s{font-weight:900}</style>`,
    good: `<style>a{font-weight:400}b{font-weight:700}</style>`,
    check: (s) => (new Set([...s.css.matchAll(/font-weight\s*:\s*(\d+|bold|normal)/gi)].map((m) => m[1])).size > 4 ? [{ message: "Mehr als vier font-weight-Werte." }] : []),
  },
  {
    id: "finish.empty-heading",
    tier: "finish",
    title: "Leere Überschrift",
    why: "Eine leere Überschrift bleibt im Gerüst stehen und liest sich als Fehler.",
    bad: `<h2></h2>`,
    good: `<h2>Kapitel</h2>`,
    check: (s) => [...s.html.matchAll(/<(h[1-6])\b[^>]*>\s*<\/\1>/gi)].map((m) => ({ message: "Leere Überschrift.", at: excerpt(m[0]) })),
  },
  {
    id: "finish.target-blank",
    tier: "finish",
    title: "Neues Fenster ohne Hinweis",
    why: "target=_blank sollte ein Rel-Hinweis begleiten; der Entwurf zeigt ohnehin keine Außenlinks.",
    bad: `<a href="#" target="_blank">x</a>`,
    good: `<a href="#" target="_blank" rel="noopener">x</a>`,
    check: (s) => s.tags.filter((t) => t.name === "a" && t.attrs["target"] === "_blank" && !/noopener/.test(t.attrs["rel"] ?? "")).map((t) => ({ message: "target=_blank ohne rel=noopener.", at: excerpt(t.raw) })),
  },
  {
    id: "finish.inline-size-attr",
    tier: "finish",
    title: "Größe über Attribute",
    why: "width/height-Attribute an Bildern ohne CSS-Gegenstück brechen das Fließen.",
    bad: `<img src="a.png" alt="" width="800">`,
    good: `<img src="a.png" alt="" style="max-width:100%">`,
    check: (s) => s.tags.filter((t) => t.name === "img" && Number(t.attrs["width"]) > 360 && !/max-width/.test(t.attrs["style"] ?? "") && !parseStyle(t.attrs["style"])["width"]).map((t) => ({ message: "Bild mit fester Breite über 360.", at: excerpt(t.raw) })),
  },
];
