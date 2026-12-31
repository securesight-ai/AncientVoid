import { describe, expect, it, vi } from "vitest";
import { Fragment } from "preact";
import { isInternalHref, parseMarkdown, parseInline, sessionAttachmentTarget, sessionFileTarget } from "../../src/shared/ui/markdown.ts";
import { Markdown } from "../../src/shared/ui/Markdown.tsx";
import { renderHook, settle } from "../support/hook-runtime.ts";

// BUG-0443: das Bild in der Antwort lädt seine Bytes über Hooks — ohne DOM läuft die Hook-Laufzeit.
vi.mock("preact/hooks", async () => (await import("../support/hook-runtime.ts")).hooks);

/** Baut Funktions-Komponenten (das Bild) ein — `Markdown()` allein liefert dafür nur den VNode-Kopf. */
const einbauen = (knoten: unknown): unknown => {
  if (Array.isArray(knoten)) return knoten.map(einbauen);
  if (knoten && typeof knoten === "object") {
    const k = knoten as { type?: unknown; props?: Record<string, unknown> };
    if (typeof k.type === "function") return einbauen((k.type as (p: Record<string, unknown>) => unknown)(k.props ?? {}));
    if (k.props) return { ...k, props: { ...k.props, children: einbauen(k.props.children) } };
  }
  return knoten;
};

/** Alle VNodes unter einem gerenderten Baum, in Reihenfolge. */
type Node = { type: unknown; props: Record<string, unknown>; children: unknown };
const flach = (knoten: unknown): Node[] =>
  Array.isArray(knoten)
    ? knoten.flatMap(flach)
    : knoten && typeof knoten === "object" && "type" in (knoten as Node)
      ? [knoten as Node, ...flach((knoten as Node).props.children)]
      : [];

describe("parseMarkdown (BUG-0067)", () => {
  it("Überschriften, Absätze und Trennlinien", () => {
    expect(parseMarkdown("## Stand\n\nZeile eins\nZeile zwei\n\n---")).toEqual([
      { kind: "heading", level: 2, content: [{ kind: "text", text: "Stand" }] },
      { kind: "paragraph", lines: [[{ kind: "text", text: "Zeile eins" }], [{ kind: "text", text: "Zeile zwei" }]] },
      { kind: "rule" },
    ]);
  });

  it("Code-Blöcke bleiben wörtlich, auch mit Markdown darin", () => {
    expect(parseMarkdown("```text\nBug: **nicht fett**\n# keine Überschrift\n```")).toEqual([
      { kind: "code", lang: "text", text: "Bug: **nicht fett**\n# keine Überschrift" },
    ]);
  });

  it("ein nicht geschlossener Code-Block läuft bis zum Ende (Streaming, abgeschnittene Antwort)", () => {
    expect(parseMarkdown("```\na\nb")).toEqual([{ kind: "code", lang: "", text: "a\nb" }]);
  });

  it("Listen, nummeriert und verschachtelt", () => {
    const blocks = parseMarkdown("1. **Fix:** eins\n2. zwei\n   - innen\n3. drei");
    expect(blocks).toHaveLength(1);
    const list = blocks[0]!;
    expect(list).toMatchObject({ kind: "list", ordered: true, start: 1 });
    if (list.kind !== "list") throw new Error();
    expect(list.items).toHaveLength(3);
    expect(list.items[0]!.content[0]).toEqual({ kind: "strong", children: [{ kind: "text", text: "Fix:" }] });
    expect(list.items[1]!.children).toEqual([{ kind: "list", ordered: false, start: 1, items: [{ content: [{ kind: "text", text: "innen" }], children: [] }] }]);
  });

  it("Tabellen mit Kopfzeile", () => {
    expect(parseMarkdown("| Feld | Wert |\n|---|---|\n| Commit | `43f43d0` |")).toEqual([
      {
        kind: "table",
        head: [[{ kind: "text", text: "Feld" }], [{ kind: "text", text: "Wert" }]],
        rows: [[[{ kind: "text", text: "Commit" }], [{ kind: "code", text: "43f43d0" }]]],
      },
    ]);
  });

  it("Zitate", () => {
    expect(parseMarkdown("> Achtung\n> zweite")).toEqual([
      { kind: "quote", blocks: [{ kind: "paragraph", lines: [[{ kind: "text", text: "Achtung" }], [{ kind: "text", text: "zweite" }]] }] },
    ]);
  });
});

describe("parseInline (BUG-0067)", () => {
  it("fett, kursiv, durchgestrichen, Inline-Code", () => {
    expect(parseInline("a **b** *c* ~~d~~ `e*f*`")).toEqual([
      { kind: "text", text: "a " },
      { kind: "strong", children: [{ kind: "text", text: "b" }] },
      { kind: "text", text: " " },
      { kind: "em", children: [{ kind: "text", text: "c" }] },
      { kind: "text", text: " " },
      { kind: "del", children: [{ kind: "text", text: "d" }] },
      { kind: "text", text: " " },
      { kind: "code", text: "e*f*" },
    ]);
  });

  it("Unterstriche in Bezeichnern sind kein Kursiv", () => {
    expect(parseInline("snake_case_name und file_path")).toEqual([{ kind: "text", text: "snake_case_name und file_path" }]);
  });

  it("Links nur für http(s) und mailto, nackte URLs werden verlinkt", () => {
    expect(parseInline("[MR](https://gitlab.com/x/-/merge_requests/1) und https://a.b/c.")).toEqual([
      { kind: "link", href: "https://gitlab.com/x/-/merge_requests/1", children: [{ kind: "text", text: "MR" }] },
      { kind: "text", text: " und " },
      { kind: "link", href: "https://a.b/c", children: [{ kind: "text", text: "https://a.b/c" }] },
      { kind: "text", text: "." },
    ]);
    // EPIC-P85 T85.2: mailto bleibt als Link durch den Parser — die Policy hält es für unverändert.
    expect(parseInline("[Post](mailto:wer@beispiel.de)")).toEqual([
      { kind: "link", href: "mailto:wer@beispiel.de", children: [{ kind: "text", text: "Post" }] },
    ]);
  });

  it("Prompt-Injection-Grenze: javascript-Links und HTML bleiben Text", () => {
    expect(parseInline("[klick](javascript:alert(1))")).toEqual([{ kind: "text", text: "[klick](javascript:alert(1))" }]);
    expect(parseInline("<img src=x onerror=alert(1)>")).toEqual([{ kind: "text", text: "<img src=x onerror=alert(1)>" }]);
  });

  it("ein einzelnes Sternchen bleibt stehen", () => {
    expect(parseInline("2 * 3 = 6")).toEqual([{ kind: "text", text: "2 * 3 = 6" }]);
  });
});

describe("Datei-Links der eigenen Session (EPIC-P92 T92.5)", () => {
  it("relative Pfade und Datei-Routen sind interne Links — Schemas, Flucht und Daten-URLs bleiben Text", () => {
    expect(parseInline("[Bericht](output/bericht.pdf)")).toEqual([{ kind: "link", href: "output/bericht.pdf", internal: true, raw: "[Bericht](output/bericht.pdf)", children: [{ kind: "text", text: "Bericht" }] }]);
    expect(parseInline("[A](#/sessions/s1/datei/output/a.pdf)")[0]).toMatchObject({ kind: "link", internal: true, href: "#/sessions/s1/datei/output/a.pdf" });
    for (const ziel of ["../a.png", "/absolut.png", "data:image/png;base64,AAAA", "javascript:alert(1)", "//evil.invalid/x", "a\\b.png", "Wort"]) {
      expect(parseInline(`[x](${ziel})`), ziel).toEqual([{ kind: "text", text: `[x](${ziel})` }]);
    }
    expect(isInternalHref("#/sessions/s1/datei/a.md")).toBe(true);
    expect(isInternalHref("#anchor")).toBe(false);
  });

  it("sessionFileTarget: nur Pfade der eigenen Session — relativ, percentkodiert, über die Route", () => {
    const s = { sessionId: "s1" };
    expect(sessionFileTarget("output/bericht.pdf", s)).toBe("output/bericht.pdf");
    expect(sessionFileTarget("output/beri%20chte.pdf#L10", s)).toBe("output/beri chte.pdf");
    expect(sessionFileTarget("#/sessions/s1/datei/output/a.pdf", s)).toBe("output/a.pdf");
    expect(sessionFileTarget("#/hosts/hx/sessions/s1/datei/deep/a%20b.md", s)).toBe("deep/a b.md");
    expect(sessionFileTarget("#/sessions/anderen/datei/output/a.pdf", s)).toBeNull();
    expect(sessionFileTarget("#/sessions/s1/datei/../a.pdf", s)).toBeNull();
    expect(sessionFileTarget("%E0%A4%A", s)).toBeNull();
    expect(sessionFileTarget("https://x.invalid/a.pdf", s)).toBeNull();
  });

  it("Markdown macht interne Links nur mit Kontext klickbar — ohne bleibt der Quelltext, extern bleibt _blank", () => {
    const text = "[Bericht](output/bericht.pdf) und [Web](https://a.b/c).";
    const ohne = flach(Markdown({ text })).filter((n) => n.type === "a");
    expect(ohne.map((n) => n.props.href)).toEqual(["https://a.b/c"]);
    expect(ohne[0]!.props.target).toBe("_blank");

    let geöffnet = "";
    const mit = flach(Markdown({ text, fileLinks: { sessionId: "s1", hrefFor: (p) => `#/sessions/s1/datei/${p}`, onOpen: (p) => (geöffnet = p) } })).filter((n) => n.type === "a");
    expect(mit.map((n) => n.props.href)).toEqual(["#/sessions/s1/datei/output/bericht.pdf", "https://a.b/c"]);
    expect(mit[0]!.props.class).toBe("file-link");
    expect(mit[0]!.props.target).toBeUndefined();
    let verhindert = false;
    (mit[0]!.props.onClick as (e: { preventDefault: () => void }) => void)({ preventDefault: () => (verhindert = true) });
    expect(geöffnet).toBe("output/bericht.pdf");
    expect(verhindert).toBe(true);
  });
});

describe("Dateipfade im Text (Nutzerwunsch 2026-12-03)", () => {
  it("nackte Pfade und Pfade in Backticks sind Datei-Knoten: angezeigt wird der Text, geöffnet der Pfad", () => {
    expect(parseInline("Geändert: apps/pwa/src/shared/ui/markdown.ts und `packages/core/src/index.ts:12`, siehe .github/workflows/ci.yml und ./scripts/x.mjs.")).toEqual([
      { kind: "text", text: "Geändert: " },
      { kind: "file", path: "apps/pwa/src/shared/ui/markdown.ts", text: "apps/pwa/src/shared/ui/markdown.ts", code: false },
      { kind: "text", text: " und " },
      { kind: "file", path: "packages/core/src/index.ts", text: "packages/core/src/index.ts:12", code: true },
      { kind: "text", text: ", siehe " },
      { kind: "file", path: ".github/workflows/ci.yml", text: ".github/workflows/ci.yml", code: false },
      { kind: "text", text: " und " },
      { kind: "file", path: "scripts/x.mjs", text: "./scripts/x.mjs", code: false },
      { kind: "text", text: "." },
    ]);
  });

  it("Prosa, Maßzahlen, absolute und fremde Pfade bleiben Text — was der Hub nicht ausliefert, wird kein Link", () => {
    for (const text of [
      "und/oder",
      "z.B./d.h.",
      "e.g./i.e.",
      "04:37/16:37 UTC",
      "Node/22.18",
      "README.md",
      "a/b/c ohne Endung",
      "~/proj/src/a.ts",
      "$HOME/proj/src/a.ts",
      "/absolut/src/a.ts",
      "../src/a.ts",
      "@ancientvoid/contracts/src/index.ts",
      "github.com/user/repo/blob/main/src/app.ts",
      "www.example.com/a/b.txt",
      "git@host:repo/src/a.ts",
      "file:///home/u/p/a.ts",
      "Linux/Ubuntu",
      "python/3.12",
    ]) {
      expect(parseInline(text), text).toEqual([{ kind: "text", text }]);
    }
    // Eine URL bleibt ein Link, kein Pfad.
    expect(parseInline("https://a.b/c/d.ts")).toEqual([{ kind: "link", href: "https://a.b/c/d.ts", children: [{ kind: "text", text: "https://a.b/c/d.ts" }] }]);
  });

  it("in Link-Texten und Code-Blöcken entsteht kein zweiter Link", () => {
    expect(parseInline("[src/a.ts](src/a.ts) und [Web](https://a.b/c/d.ts)")).toEqual([
      { kind: "link", href: "src/a.ts", internal: true, raw: "[src/a.ts](src/a.ts)", children: [{ kind: "text", text: "src/a.ts" }] },
      { kind: "text", text: " und " },
      { kind: "link", href: "https://a.b/c/d.ts", children: [{ kind: "text", text: "Web" }] },
    ]);
    expect(parseMarkdown('```\nimport x from "src/a.ts";\n```')).toEqual([{ kind: "code", lang: "", text: 'import x from "src/a.ts";' }]);
  });

  it("Markdown macht Datei-Knoten nur mit Kontext klickbar — ohne bleiben Text und Code, wie sie dastanden", () => {
    const text = "Siehe src/a.ts und `src/b.ts:12`.";
    const ohne = flach(Markdown({ text }));
    expect(ohne.map((n) => n.type)).toEqual(["div", "p", Fragment, "code"]);
    expect(ohne[3]!.props.children).toBe("src/b.ts:12");

    const geöffnet: string[] = [];
    const mit = flach(Markdown({ text, fileLinks: { sessionId: "s1", hrefFor: (p) => `#/sessions/s1/datei/${p}`, onOpen: (p) => geöffnet.push(p) } })).filter((n) => n.type === "a");
    expect(mit.map((n) => [n.props.href, n.props.class, n.props["data-testid"]])).toEqual([
      ["#/sessions/s1/datei/src/a.ts", "file-link", "file-link"],
      ["#/sessions/s1/datei/src/b.ts", "file-link", "file-link"],
    ]);
    // Der Backtick-Pfad bleibt Code im Link; der Klick öffnet die Datei ohne Zeilennummer.
    expect(flach(mit[1]!.props.children).map((n) => n.type)).toEqual(["code"]);
    for (const n of mit) (n.props.onClick as (e: { preventDefault: () => void }) => void)({ preventDefault: () => undefined });
    expect(geöffnet).toEqual(["src/a.ts", "src/b.ts"]);
  });
});

describe("Bilder im Chat (BUG-0443)", () => {
  it("![Alt](pfad) ist ein Bild-Knoten, [Alt](pfad) bleibt der Link von davor", () => {
    expect(parseInline("![Stand](renders/stand.png)")).toEqual([{ kind: "image", alt: "Stand", src: "renders/stand.png" }]);
    expect(parseInline("![](renders/stand.png)")).toEqual([{ kind: "image", alt: "", src: "renders/stand.png" }]);
    expect(parseInline("[Stand](renders/stand.png)")).toEqual([
      { kind: "link", href: "renders/stand.png", internal: true, raw: "[Stand](renders/stand.png)", children: [{ kind: "text", text: "Stand" }] },
    ]);
    // Ein Bild in einer Liste/im Fett bleibt Bild — der Knoten steht im Text, nicht im Label.
    expect(parseInline("**![Stand](renders/stand.png)**")[0]).toMatchObject({ kind: "strong" });
  });

  it("ohne Kontext, ohne Lieferant oder außerhalb der Session bleibt Text stehen — kein Abruf", () => {
    const ohneKontext = flach(Markdown({ text: "![Stand](renders/stand.png)" }));
    expect(ohneKontext.map((n) => n.type)).toContain("span");
    expect(flach(ohneKontext).some((n) => n.type === "img")).toBe(false);

    const ohneLieferanten = flach(Markdown({ text: "![Stand](renders/stand.png)", fileLinks: { sessionId: "s1", hrefFor: (p) => p, onOpen: () => undefined } }));
    expect(ohneLieferanten.filter((n) => n.props.class === "md-bild-ohne-bild").map((n) => n.props.children)).toEqual(["Stand"]);

    // Absolute Pfade, andere Sessions und Schemas löst keine Session zu — genau dort kam der 404.
    for (const ziel of ["/home/kaib/andere/repo/x.png", "#/sessions/anderen/datei/a.png", "https://x.invalid/a.png", "javascript:alert(1)"]) {
      const knoten = flach(Markdown({
        text: `![x](${ziel})`,
        fileLinks: { sessionId: "s1", hrefFor: (p) => p, onOpen: () => undefined, imageSrc: async () => "blob:sollte-nicht" },
      }));
      expect(knoten.filter((n) => n.type === "img"), ziel).toEqual([]);
      expect(knoten.some((n) => n.props.class === "md-bild-ohne-bild"), ziel).toBe(true);
    }
  });

  it("mit Kontext und Lieferant wird das Bild geladen — der Pfad geht an die Session, die Bytes kommen als Objekt-URL", async () => {
    const angefragt: string[] = [];
    const kontext = {
      sessionId: "s1",
      hrefFor: (p: string) => `#/sessions/s1/datei/${p}`,
      onOpen: () => undefined,
      imageSrc: async (p: string) => {
        angefragt.push(p);
        return "blob:stand";
      },
    };
    const mount = renderHook(() => einbauen(Markdown({ text: "![Stand](renders/stand.png)", fileLinks: kontext })));
    await settle();
    const bilder = flach(mount.rerender()).filter((n) => n.type === "img");
    expect(bilder.map((n) => [n.props.src, n.props.alt, n.props.class])).toEqual([["blob:stand", "Stand", "md-bild"]]);
    expect(angefragt).toEqual(["renders/stand.png"]);
    mount.unmount();
  });

  it("ein Bild, das die Session nicht hergibt, wird zum Dateilink statt zu einem rohen 404", async () => {
    const mount = renderHook(() =>
      einbauen(Markdown({
        text: "![Stand](renders/weg.png)",
        fileLinks: { sessionId: "s1", hrefFor: (p) => `#/sessions/s1/datei/${p}`, onOpen: () => undefined, imageSrc: async () => { throw new Error("404"); } },
      })),
    );
    await settle();
    const knoten = flach(mount.rerender());
    expect(knoten.filter((n) => n.type === "img")).toEqual([]);
    const stand = knoten.find((n) => n.props["data-testid"] === "md-image-fehler");
    expect(stand).toBeTruthy();
    expect(flach(stand!.props.children).filter((n) => n.type === "a").map((n) => n.props.href)).toEqual(["#/sessions/s1/datei/renders/weg.png"]);
    mount.unmount();
  });
});

describe("Bild aus dem Anhang-Speicher (BUG-0443, Import aus freigegebener Wurzel)", () => {
  it("sessionAttachmentTarget nimmt nur Anhänge dieser Session", () => {
    const s = { sessionId: "s1" };
    expect(sessionAttachmentTarget("#/sessions/s1/anhang/abc12345", s)).toBe("abc12345");
    expect(sessionAttachmentTarget("#/hosts/hx/sessions/s1/anhang/abc12345", s)).toBe("abc12345");
    expect(sessionAttachmentTarget("#/sessions/anderen/anhang/abc12345", s)).toBeNull();
    expect(sessionAttachmentTarget("#/sessions/s1/anhang/..%2F..%2Fetc", s)).toBeNull();
    expect(sessionAttachmentTarget("https://x.invalid/a.png", s)).toBeNull();
  });

  it("das Bild wird über die Anhang-Route geladen — nicht über den Datei-Pfad", async () => {
    let dateiPfade = 0;
    const anhangFragen: string[] = [];
    const mount = renderHook(() =>
      einbauen(Markdown({
        text: "![Stand](#/sessions/s1/anhang/abc12345)",
        fileLinks: {
          sessionId: "s1",
          hrefFor: (p) => p,
          onOpen: () => undefined,
          imageSrc: async () => { dateiPfade += 1; return null; },
          anhangSrc: async (id) => { anhangFragen.push(id); return `blob:${id}`; },
        },
      })),
    );
    await settle();
    const bilder = flach(mount.rerender()).filter((n) => n.type === "img");
    expect(bilder.map((n) => n.props.src)).toEqual(["blob:abc12345"]);
    expect(anhangFragen).toEqual(["abc12345"]);
    expect(dateiPfade).toBe(0);
    mount.unmount();
  });
});

describe("Video-Adressen in einer Antwort", () => {
  const bauen = async (text: string) => {
    const mount = renderHook(() => einbauen(Markdown({ text })));
    await settle();
    const knoten = flach(mount.rerender());
    mount.unmount();
    return knoten;
  };

  it("eine angesprochene YouTube-Adresse steht als Spieler in der Antwort — ohne Klick vorher", async () => {
    const knoten = await bauen("Siehe https://www.youtube.com/watch?v=dQw4w9WgXcQ gleich hier.");
    const spieler = knoten.filter((n) => n.type === "iframe");
    expect(spieler.map((n) => n.props.class)).toEqual(["md-video-spieler"]);
    expect(String(spieler[0]!.props.src)).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  });

  it("während die Antwort noch geschrieben wird, lädt der Spieler nur die ganze Kennung, nie ein Bruchstück", async () => {
    for (const adresse of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ", "https://youtube.com/shorts/dQw4w9WgXcQ"]) {
      const voll = `Schau: ${adresse} und weiter`;
      const geladen = new Set<string>();
      for (let n = 1; n <= voll.length; n++) for (const k of await bauen(voll.slice(0, n))) if (k.type === "iframe") geladen.add(String(k.props.src));
      expect([...geladen], adresse).toEqual(["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"]);
    }
  });

  it("der Kurzlink zählt genauso, andere Seiten bleiben normale Links", async () => {
    const kurz = await bauen("https://youtu.be/dQw4w9WgXcQ");
    expect(kurz.filter((n) => n.props.class === "md-video-spieler").length).toBe(1);
    const andere = await bauen("https://example.org/watch?v=dQw4w9WgXcQ");
    expect(andere.filter((n) => n.type === "iframe")).toEqual([]);
    expect(andere.filter((n) => n.type === "a" && String(n.props.href).includes("example.org")).length).toBe(1);
  });
});
