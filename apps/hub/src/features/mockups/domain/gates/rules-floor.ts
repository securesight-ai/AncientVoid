import { contrast, excerpt, innerText, parseColor } from "./scan.ts";
import type { GateRule, Hit } from "./types.ts";

const INTERACTIVE_INPUT_SKIP = new Set(["hidden", "submit", "button", "reset", "image"]);

function sizePx(v: string | undefined): number | undefined {
  const m = v ? /^(\d+(?:\.\d+)?)px$/.exec(v.trim()) : null;
  return m ? Number(m[1]) : undefined;
}

export const FLOOR_RULES: GateRule[] = [
  {
    id: "floor.lang",
    tier: "floor",
    title: "Seitensprache fehlt",
    why: "Ohne lang raten Vorleser und Silbentrennung die Sprache.",
    bad: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>T</title></head><body><main><h1>A</h1></main></body></html>`,
    good: `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>T</title></head><body><main><h1>A</h1></main></body></html>`,
    check: (s) => {
      const h = s.tags.find((t) => t.name === "html");
      return h && h.attrs["lang"] ? [] : [{ message: "Das html-Element braucht ein lang-Attribut." }];
    },
  },
  {
    id: "floor.title",
    tier: "floor",
    title: "Seitentitel fehlt",
    why: "Der Titel benennt den Screen im Tab, im Verlauf und für Hilfstechnik.",
    bad: `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main><h1>A</h1></main></body></html>`,
    good: `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Start</title></head><body><main><h1>A</h1></main></body></html>`,
    check: (s) => (/<title[^>]*>\s*\S[\s\S]*?<\/title>/i.test(s.html) ? [] : [{ message: "Kein nichtleeres title-Element." }]),
  },
  {
    id: "floor.viewport",
    tier: "floor",
    title: "Viewport-Meta fehlt",
    why: "Ohne Viewport-Angabe rendert das Handy die Desktop-Breite und der Entwurf lügt über das Mobilbild.",
    bad: `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>T</title></head><body><main><h1>A</h1></main></body></html>`,
    good: `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>T</title></head><body><main><h1>A</h1></main></body></html>`,
    check: (s) => (s.tags.some((t) => t.name === "meta" && t.attrs["name"] === "viewport") ? [] : [{ message: "meta name=viewport fehlt." }]),
  },
  {
    id: "floor.zoom",
    tier: "floor",
    title: "Zoom gesperrt",
    why: "Wer die Schrift vergrößern muss, darf nicht ausgesperrt werden.",
    bad: `<meta name="viewport" content="width=device-width, user-scalable=no">`,
    good: `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    check: (s) =>
      s.tags
        .filter((t) => t.name === "meta" && t.attrs["name"] === "viewport")
        .filter((t) => /user-scalable\s*=\s*(no|0)/i.test(t.attrs["content"] ?? "") || /maximum-scale\s*=\s*1(\.0)?\b/i.test(t.attrs["content"] ?? ""))
        .map((t) => ({ message: "Der Viewport sperrt das Zoomen.", at: excerpt(t.raw) })),
  },
  {
    id: "floor.img-alt",
    tier: "floor",
    title: "Bild ohne Alternativtext",
    why: "Ein Bild ohne alt wird als Dateiname vorgelesen; dekorative Bilder tragen alt=\"\".",
    bad: `<img src="a.png">`,
    good: `<img src="a.png" alt="Produktfoto">`,
    check: (s) => s.tags.filter((t) => t.name === "img" && !("alt" in t.attrs)).map((t) => ({ message: "img ohne alt.", at: excerpt(t.raw) })),
  },
  {
    id: "floor.button-name",
    tier: "floor",
    title: "Schaltfläche ohne Namen",
    why: "Eine Schaltfläche ohne Text oder Label ist für Hilfstechnik nicht bedienbar.",
    bad: `<button type="button"></button>`,
    good: `<button type="button">Speichern</button>`,
    check: (s) =>
      s.tags
        .filter((t) => t.name === "button" && !t.attrs["aria-label"] && !t.attrs["aria-labelledby"] && !t.attrs["title"])
        .filter((t) => innerText(s.html, t) === "")
        .map((t) => ({ message: "button ohne sichtbaren Text oder aria-label.", at: excerpt(t.raw) })),
  },
  {
    id: "floor.link-name",
    tier: "floor",
    title: "Link ohne Namen",
    why: "Ein Link ohne Text lässt sich weder anspringen noch erkennen, wohin er führt.",
    bad: `<a href="#"></a>`,
    good: `<a href="#">Zur Übersicht</a>`,
    check: (s) =>
      s.tags
        .filter((t) => t.name === "a" && "href" in t.attrs && !t.attrs["aria-label"] && !t.attrs["aria-labelledby"] && !t.attrs["title"])
        .filter((t) => innerText(s.html, t) === "")
        .map((t) => ({ message: "a ohne Text oder aria-label.", at: excerpt(t.raw) })),
  },
  {
    id: "floor.input-label",
    tier: "floor",
    title: "Feld ohne Beschriftung",
    why: "Ein Platzhalter ersetzt kein Label: er verschwindet beim Tippen und wird nicht überall vorgelesen.",
    bad: `<input type="text" placeholder="Name">`,
    good: `<label for="n">Name</label><input id="n" type="text">`,
    check: (s) => {
      const labelled = new Set(s.tags.filter((t) => t.name === "label" && t.attrs["for"]).map((t) => t.attrs["for"]!));
      const wrapped = [...s.html.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/gi)].map((m) => m[0]);
      return s.tags
        .filter((t) => ["input", "select", "textarea"].includes(t.name))
        .filter((t) => !INTERACTIVE_INPUT_SKIP.has((t.attrs["type"] ?? "text").toLowerCase()))
        .filter((t) => !t.attrs["aria-label"] && !t.attrs["aria-labelledby"] && !(t.attrs["id"] && labelled.has(t.attrs["id"])))
        .filter((t) => !wrapped.some((w) => w.includes(t.raw)))
        .map((t) => ({ message: "Feld ohne label, aria-label oder aria-labelledby.", at: excerpt(t.raw) }));
    },
  },
  {
    id: "floor.focus-visible",
    tier: "floor",
    title: "Fokus unsichtbar gemacht",
    why: "Wer mit Tastatur navigiert, muss sehen, wo er steht. outline:none ist nur mit Ersatz erlaubt.",
    bad: `<style>a{outline:none}</style><a href="#">x</a>`,
    good: `<style>a{outline:none}a:focus-visible{outline:2px solid #06c}</style><a href="#">x</a>`,
    check: (s) => {
      const kills = s.blocks.filter((b) => /^(none|0)\b/.test(b.decls["outline"] ?? "") && !/:focus-visible|:focus-within/.test(b.selector));
      if (kills.length === 0) return [];
      const replaced = s.blocks.some((b) => /:focus/.test(b.selector) && (/outline|box-shadow|border/.test(b.body) && !/outline\s*:\s*(none|0)\b/.test(b.body)));
      return replaced ? [] : [{ message: "outline wird entfernt, ohne :focus-visible-Ersatz.", at: excerpt(kills[0]!.selector) }];
    },
  },
  {
    id: "floor.reduced-motion",
    tier: "floor",
    title: "Bewegung ohne Reduktionsweg",
    why: "Animationen müssen sich für Menschen mit Bewegungsempfindlichkeit abschalten lassen.",
    bad: `<style>.a{animation:spin 1s infinite}</style><div class="a">x</div>`,
    good: `<style>.a{animation:spin 1s infinite}@media (prefers-reduced-motion: reduce){.a{animation:none}}</style><div class="a">x</div>`,
    check: (s) => {
      const moves = /(^|[;{\s])(animation|transition)\s*:/.test(s.css) || /@keyframes/.test(s.css);
      return moves && !/prefers-reduced-motion/.test(s.css) ? [{ message: "Animation oder Übergang ohne prefers-reduced-motion." }] : [];
    },
  },
  {
    id: "floor.tap-size",
    tier: "floor",
    title: "Tippfläche unter 44 px",
    why: "Kleinere Ziele treffen Daumen am Handy nicht verlässlich.",
    bad: `<button type="button" style="height:28px">OK</button>`,
    good: `<button type="button" style="height:44px">OK</button>`,
    check: (s) => {
      const hits: Hit[] = [];
      for (const t of s.tags) {
        if (!["button", "a", "input", "select"].includes(t.name)) continue;
        const style = parseStyle(t.attrs["style"]);
        const h = sizePx(style["height"]);
        const w = sizePx(style["width"]);
        if ((h !== undefined && h < 44) || (w !== undefined && w < 44 && t.name !== "a")) hits.push({ message: "Interaktives Element kleiner als 44 px.", at: excerpt(t.raw) });
      }
      for (const b of s.blocks) {
        if (!/(^|[\s,>])(button|input|select|\.btn|\.wf-btn)(?![\w-])/.test(b.selector)) continue;
        const h = sizePx(b.decls["height"]);
        if (h !== undefined && h < 44) hits.push({ message: "Interaktives Element kleiner als 44 px.", at: excerpt(b.selector) });
      }
      return hits;
    },
  },
  {
    id: "floor.fixed-width",
    tier: "floor",
    title: "Feste Breite über 360 px",
    why: "Eine starre Breite über der Handybreite erzwingt waagerechtes Scrollen.",
    bad: `<div style="width:640px">x</div>`,
    good: `<div style="max-width:640px;width:100%">x</div>`,
    check: (s) => {
      const hits: Hit[] = [];
      const over = (v: string | undefined): boolean => {
        const n = sizePx(v);
        return n !== undefined && n > 360;
      };
      for (const t of s.tags) {
        const style = parseStyle(t.attrs["style"]);
        if (over(style["width"]) || over(style["min-width"])) hits.push({ message: "Feste Breite über 360 px.", at: excerpt(t.raw) });
      }
      for (const b of s.blocks) {
        if (/^(html|body)\b/.test(b.selector) && over(b.decls["width"])) hits.push({ message: "Feste Breite über 360 px.", at: excerpt(b.selector) });
        else if (!/@media/.test(b.selector) && (over(b.decls["width"]) || over(b.decls["min-width"]))) hits.push({ message: "Feste Breite über 360 px.", at: excerpt(b.selector) });
      }
      return hits;
    },
  },
  {
    id: "floor.contrast",
    tier: "floor",
    title: "Kontrast unter 4,5 : 1",
    why: "Text mit zu wenig Kontrast ist im Freien und für Sehschwache nicht lesbar.",
    bad: `<style>p{color:#999;background:#fff}</style><p>Text</p>`,
    good: `<style>p{color:#333;background:#fff}</style><p>Text</p>`,
    check: (s) => {
      const hits: Hit[] = [];
      const pair = (fg: string | undefined, bg: string | undefined, at: string): void => {
        const a = fg ? parseColor(fg) : undefined;
        const b = bg ? parseColor(bg) : undefined;
        if (a && b && contrast(a, b) < 4.5) hits.push({ message: `Kontrast ${contrast(a, b).toFixed(2)} : 1 (nötig 4,5).`, at });
      };
      for (const b of s.blocks) pair(b.decls["color"], b.decls["background"] ?? b.decls["background-color"], excerpt(b.selector));
      for (const t of s.tags) {
        const st = parseStyle(t.attrs["style"]);
        pair(st["color"], st["background"] ?? st["background-color"], excerpt(t.raw));
      }
      return hits;
    },
  },
  {
    id: "floor.invented-facts",
    tier: "floor",
    title: "Erfundene Zahlen und Kontakte",
    why: "Ein Entwurf darf keine Preise, Prozente oder Kontaktdaten behaupten, die nicht gekennzeichnet Platzhalter sind.",
    bad: `<p>Jetzt nur 49,90 € — 98 % zufrieden</p>`,
    good: `<p><span data-ph>Preis</span></p>`,
    check: (s) => {
      const m = /\d[\d.,]*\s?(%|€|\$|£|Mio\.?|Prozent)|[\w.+-]+@[\w-]+\.[a-z]{2,}|\+?\d[\d ()/-]{8,}\d/i.exec(s.text);
      return m ? [{ message: "Konkrete Zahl oder Kontaktangabe ohne Platzhalter-Kennzeichnung (data-ph).", at: excerpt(m[0]) }] : [];
    },
  },
  {
    id: "floor.no-network",
    tier: "floor",
    title: "Externe Ladeziele",
    why: "Ein Entwurf muss offline und in der Sandbox funktionieren; Fremdquellen werden dort ohnehin gesperrt.",
    bad: `<script src="https://cdn.example.com/x.js"></script>`,
    good: `<script src="../../_kit/wire.js"></script>`,
    check: (s) =>
      s.tags
        .filter((t) => (t.name === "script" && /^(https?:)?\/\//i.test(t.attrs["src"] ?? "")) || (t.name === "link" && /^(https?:)?\/\//i.test(t.attrs["href"] ?? "")) || (t.name === "img" && /^(https?:)?\/\//i.test(t.attrs["src"] ?? "")))
        .map((t) => ({ message: "Externe Ressource.", at: excerpt(t.raw) })),
  },
];

export function parseStyle(v: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (v ?? "").split(";")) {
    const i = part.indexOf(":");
    if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  }
  return out;
}
