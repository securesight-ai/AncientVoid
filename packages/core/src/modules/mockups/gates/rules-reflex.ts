import { excerpt, innerText } from "./scan.ts";
import type { GateRule } from "./types.ts";
import { parseStyle } from "./rules-floor.ts";

const GENERIC_LINK = /^(hier|hier klicken|mehr|mehr erfahren|weiter|click here|here|more|read more|link)$/i;
const SLOP_HUES = /#(8b5cf6|7c3aed|6366f1|a855f7|9333ea)\b|\b(purple|violet|indigo)\b/i;

function fontFamilies(css: string): Set<string> {
  const out = new Set<string>();
  for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) {
    const first = m[1]!.split(",")[0]!.trim().replace(/["']/g, "").toLowerCase();
    if (first && !/^(inherit|initial|unset|var\()/.test(first) && !/^(sans-serif|serif|monospace|system-ui)$/.test(first)) out.add(first);
  }
  return out;
}

export const REFLEX_RULES: GateRule[] = [
  {
    id: "reflex.h1-missing",
    tier: "reflex",
    title: "Keine Hauptüberschrift",
    why: "Jede Seite braucht eine h1, die sagt, worum es geht.",
    bad: `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>T</title></head><body><main><p>x</p></main></body></html>`,
    good: `<h1>Titel</h1>`,
    check: (s) => (s.tags.some((t) => t.name === "h1") ? [] : [{ message: "Keine h1." }]),
  },
  {
    id: "reflex.h1-multiple",
    tier: "reflex",
    title: "Mehrere Hauptüberschriften",
    why: "Zwei h1 verwischen, was der Screen ist.",
    bad: `<h1>Zwei</h1>`,
    good: `<h2>Zwei</h2>`,
    check: (s) => (s.tags.filter((t) => t.name === "h1").length > 1 ? [{ message: "Mehr als eine h1." }] : []),
  },
  {
    id: "reflex.heading-skip",
    tier: "reflex",
    title: "Überschriftenstufe übersprungen",
    why: "Sprünge (h2 → h4) zerstören die Gliederung für Vorleser.",
    bad: `<h3>Sprung</h3>`,
    good: `<h2>Stufe</h2>`,
    check: (s) => {
      let prev = 0;
      for (const t of s.tags) {
        const m = /^h([1-6])$/.exec(t.name);
        if (!m) continue;
        const n = Number(m[1]);
        if (prev > 0 && n > prev + 1) return [{ message: `h${prev} → h${n}.`, at: excerpt(t.raw) }];
        prev = n;
      }
      return [];
    },
  },
  {
    id: "reflex.main-missing",
    tier: "reflex",
    title: "Kein main-Bereich",
    why: "Das main-Landmark erlaubt, direkt zum Inhalt zu springen.",
    bad: `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>T</title></head><body><h1>A</h1></body></html>`,
    good: `<main><h1>A</h1></main>`,
    check: (s) => (s.tags.some((t) => t.name === "main" || t.attrs["role"] === "main") ? [] : [{ message: "Kein main." }]),
  },
  {
    id: "reflex.nav-label",
    tier: "reflex",
    title: "Mehrere Navigationen ohne Namen",
    why: "Mehrere nav-Bereiche müssen sich unterscheiden lassen.",
    bad: `<nav><a href="#">A</a></nav><nav><a href="#">B</a></nav>`,
    good: `<nav aria-label="Haupt"><a href="#">A</a></nav><nav aria-label="Fuß"><a href="#">B</a></nav>`,
    check: (s) => {
      const navs = s.tags.filter((t) => t.name === "nav");
      return navs.length > 1 && navs.some((t) => !t.attrs["aria-label"] && !t.attrs["aria-labelledby"]) ? [{ message: "nav ohne aria-label bei mehreren Navigationen." }] : [];
    },
  },
  {
    id: "reflex.lorem",
    tier: "reflex",
    title: "Blindtext",
    why: "Lorem ipsum verdeckt, ob die echte Textlänge passt; Platzhalter gehören in data-ph.",
    bad: `<p>Lorem ipsum dolor sit amet</p>`,
    good: `<p><span data-ph>Beschreibung</span></p>`,
    check: (s) => (/lorem ipsum/i.test(s.text) ? [{ message: "Lorem ipsum im Text." }] : []),
  },
  {
    id: "reflex.tabindex-positive",
    tier: "reflex",
    title: "Positiver tabindex",
    why: "Ein positiver tabindex überschreibt die natürliche Reihenfolge und verwirrt.",
    bad: `<button type="button" tabindex="3">A</button>`,
    good: `<button type="button" tabindex="0">A</button>`,
    check: (s) => s.tags.filter((t) => Number(t.attrs["tabindex"]) > 0).map((t) => ({ message: "tabindex > 0.", at: excerpt(t.raw) })),
  },
  {
    id: "reflex.div-click",
    tier: "reflex",
    title: "Klickfläche ohne Rolle",
    why: "Ein div mit Klick-Handler ist per Tastatur nicht erreichbar, solange es kein button ist.",
    bad: `<div onclick="go()">Los</div>`,
    good: `<button type="button" onclick="go()">Los</button>`,
    check: (s) => s.tags.filter((t) => ["div", "span", "li"].includes(t.name) && "onclick" in t.attrs && !t.attrs["role"]).map((t) => ({ message: "Klick auf nicht-interaktivem Element.", at: excerpt(t.raw) })),
  },
  {
    id: "reflex.gradient-text",
    tier: "reflex",
    title: "Verlaufs-Schrift",
    why: "Text im Farbverlauf ist ein Wiedererkennungs-Klischee und oft schlecht lesbar.",
    bad: `<style>h1{background:linear-gradient(red,blue);-webkit-background-clip:text}</style><h2>x</h2>`,
    good: `<style>h1{color:#222}</style><h2>x</h2>`,
    check: (s) => (/background-clip\s*:\s*text/i.test(s.css) ? [{ message: "background-clip:text." }] : []),
  },
  {
    id: "reflex.slop-gradient",
    tier: "reflex",
    title: "Lila Standard-Verlauf",
    why: "Der violette Verlauf ist der meistgesehene Modell-Standard; eine bewusste Richtung sieht anders aus.",
    bad: `<style>body{background:linear-gradient(135deg,#6366f1,#8b5cf6)}</style><p>x</p>`,
    good: `<style>body{background:linear-gradient(135deg,#123,#345)}</style><p>x</p>`,
    check: (s) => (/linear-gradient\([^)]*\)/i.test(s.css) && s.css.match(/linear-gradient\([^)]*\)/gi)!.some((g) => SLOP_HUES.test(g)) ? [{ message: "Verlauf in Violett/Indigo." }] : []),
  },
  {
    id: "reflex.emoji-icons",
    tier: "reflex",
    title: "Emoji als Symbol",
    why: "Emojis rendern je Gerät anders; eine Symbolfamilie bleibt gleich.",
    bad: `<button type="button">🚀 Start</button>`,
    good: `<button type="button">Start</button>`,
    check: (s) => {
      const m = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.exec(s.text);
      return m ? [{ message: "Emoji im sichtbaren Text.", at: m[0] }] : [];
    },
  },
  {
    id: "reflex.font-count",
    tier: "reflex",
    title: "Mehr als zwei Schriftfamilien",
    why: "Drei und mehr Familien wirken beliebig; zwei (Überschrift, Text) genügen.",
    bad: `<style>a{font-family:Alpha}b{font-family:Beta}i{font-family:Gamma}</style><p>x</p>`,
    good: `<style>a{font-family:Alpha}b{font-family:Beta}</style><p>x</p>`,
    check: (s) => (fontFamilies(s.css).size > 2 ? [{ message: `${fontFamilies(s.css).size} Schriftfamilien.` }] : []),
  },
  {
    id: "reflex.small-text",
    tier: "reflex",
    title: "Text unter 12 px",
    why: "Kleiner als 12 px liest niemand am Handy.",
    bad: `<style>p{font-size:10px}</style><p>x</p>`,
    good: `<style>p{font-size:14px}</style><p>x</p>`,
    check: (s) => {
      const hits = [...s.css.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)px/gi)].filter((m) => Number(m[1]) < 12);
      const inl = s.tags.filter((t) => /^(\d+(?:\.\d+)?)px$/.test(parseStyle(t.attrs["style"])["font-size"] ?? "") && Number(parseStyle(t.attrs["style"])["font-size"]!.replace("px", "")) < 12);
      return [...hits.map((m) => ({ message: `font-size ${m[1]}px.` })), ...inl.map((t) => ({ message: "font-size unter 12 px.", at: excerpt(t.raw) }))];
    },
  },
  {
    id: "reflex.tight-leading",
    tier: "reflex",
    title: "Zeilenabstand 1,0",
    why: "Fließtext braucht mindestens 1,3 Zeilenhöhe.",
    bad: `<style>p{line-height:1}</style><p>x</p>`,
    good: `<style>p{line-height:1.5}</style><p>x</p>`,
    check: (s) => (/line-height\s*:\s*1(\.0+)?\s*[;}]/i.test(s.css) ? [{ message: "line-height 1." }] : []),
  },
  {
    id: "reflex.justify",
    tier: "reflex",
    title: "Blocksatz",
    why: "Blocksatz reißt in schmalen Spalten Löcher.",
    bad: `<style>p{text-align:justify}</style><p>x</p>`,
    good: `<style>p{text-align:left}</style><p>x</p>`,
    check: (s) => (/text-align\s*:\s*justify/i.test(s.css) ? [{ message: "text-align:justify." }] : []),
  },
  {
    id: "reflex.hover-only",
    tier: "reflex",
    title: "Nur-Hover-Zustand",
    why: "Was nur per Hover erscheint, fehlt am Handy und per Tastatur.",
    bad: `<style>.m:hover .s{display:block}</style><div class="m">x</div>`,
    good: `<style>.m:hover .s,.m:focus-within .s{display:block}</style><div class="m">x</div>`,
    check: (s) => s.blocks.filter((b) => /:hover/.test(b.selector) && /display\s*:\s*(block|flex|grid)|visibility\s*:\s*visible/.test(b.body) && !/:focus/.test(b.selector) && !s.blocks.some((o) => /:focus/.test(o.selector) && o.selector.replace(/:focus[\w-]*/g, ":hover") === b.selector)).map((b) => ({ message: "Inhalt nur per :hover sichtbar.", at: excerpt(b.selector) })),
  },
  {
    id: "reflex.important",
    tier: "reflex",
    title: "Viele !important",
    why: "Mehr als fünf !important deuten auf Kaskaden-Kämpfe hin.",
    bad: `<style>a{color:red!important}b{color:red!important}i{color:red!important}u{color:red!important}s{color:red!important}p{color:red!important}</style>`,
    good: `<style>a{color:red!important}</style>`,
    check: (s) => ((s.css.match(/!important/g) ?? []).length > 5 ? [{ message: "Mehr als fünf !important." }] : []),
  },
  {
    id: "reflex.link-text",
    tier: "reflex",
    title: "Nichtssagender Linktext",
    why: "„Hier“ oder „Mehr“ sagt außerhalb des Satzes nichts.",
    bad: `<a href="#">hier klicken</a>`,
    good: `<a href="#">Preise ansehen</a>`,
    check: (s) => s.tags.filter((t) => t.name === "a" && GENERIC_LINK.test(innerText(s.html, t))).map((t) => ({ message: "Generischer Linktext.", at: excerpt(innerText(s.html, t)) })),
  },
  {
    id: "reflex.table-header",
    tier: "reflex",
    title: "Tabelle ohne Kopfzeile",
    why: "Ohne th lässt sich keine Zelle einer Spalte zuordnen.",
    bad: `<table><tr><td>a</td></tr></table>`,
    good: `<table><tr><th scope="col">A</th></tr><tr><td>a</td></tr></table>`,
    check: (s) => (s.tags.some((t) => t.name === "table") && !s.tags.some((t) => t.name === "th") ? [{ message: "table ohne th." }] : []),
  },
  {
    id: "reflex.iframe-title",
    tier: "reflex",
    title: "Eingebetteter Rahmen ohne Titel",
    why: "iframe ohne title ist ein Rätsel für Vorleser.",
    bad: `<iframe src="a.html"></iframe>`,
    good: `<iframe src="a.html" title="Vorschau"></iframe>`,
    check: (s) => s.tags.filter((t) => t.name === "iframe" && !t.attrs["title"]).map((t) => ({ message: "iframe ohne title.", at: excerpt(t.raw) })),
  },
  {
    id: "reflex.autoplay",
    tier: "reflex",
    title: "Automatisch startende Medien",
    why: "Autoplay stört und verbraucht Daten.",
    bad: `<video autoplay></video>`,
    good: `<video controls></video>`,
    check: (s) => s.tags.filter((t) => ["video", "audio"].includes(t.name) && "autoplay" in t.attrs).map((t) => ({ message: "autoplay.", at: excerpt(t.raw) })),
  },
  {
    id: "reflex.caps-text",
    tier: "reflex",
    title: "Fließtext in Großbuchstaben",
    why: "Versalien über mehrere Zeilen lesen sich schwer.",
    bad: `<style>p{text-transform:uppercase}</style><p>x</p>`,
    good: `<style>.k{text-transform:uppercase}</style><p>x</p>`,
    check: (s) => s.blocks.filter((b) => /text-transform\s*:\s*uppercase/i.test(b.body) && /(^|[\s,])p\b/.test(b.selector)).map((b) => ({ message: "Absatz in Versalien.", at: excerpt(b.selector) })),
  },
];
