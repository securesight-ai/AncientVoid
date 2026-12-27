import { describe, expect, it } from "vitest";
import { imageMime, indexIcons, isIndexedIcon, resolveIconPath } from "../../../src/features/apps/domain/icon-index.ts";

/** EPIC-P125 T125.5: Das Symbolverzeichnis mit den Regeln des Starters. */
const ICONS = "/icons";

describe("indexIcons", () => {
  it("ein Name, ein Pfad: SVG gewinnt immer vor PNG; unter Gleichen das frühere Verzeichnis", () => {
    const dirs = [
      [
        `${ICONS}/eigener/hicolor/scalable/apps/zen.svg`,
        `${ICONS}/eigener/hicolor/48x48/apps/zen.png`,
        `${ICONS}/eigener/hicolor/48x48/apps/karte.png`,
        `${ICONS}/eigener/hicolor/scalable/apps/uhr.svg`,
      ],
      [
        `${ICONS}/system/Adwaita/scalable/apps/zen.svg`,
        `${ICONS}/system/Adwaita/scalable/apps/karte.svg`,
        `${ICONS}/system/Adwaita/scalable/apps/uhr.svg`,
        `${ICONS}/system/Adwaita/48x48/apps/andere.png`,
        `${ICONS}/system/Adwaita/48x48/apps/tasche.png`,
      ],
      [`${ICONS}/pixmaps/tasche.png`, `${ICONS}/pixmaps/karte.png`],
    ];
    expect(indexIcons(dirs)).toEqual(
      new Map([
        ["zen", `${ICONS}/eigener/hicolor/scalable/apps/zen.svg`],
        ["karte", `${ICONS}/system/Adwaita/scalable/apps/karte.svg`],
        ["uhr", `${ICONS}/eigener/hicolor/scalable/apps/uhr.svg`],
        ["andere", `${ICONS}/system/Adwaita/48x48/apps/andere.png`],
        ["tasche", `${ICONS}/system/Adwaita/48x48/apps/tasche.png`],
      ]),
    );
  });

  it("im selben Verzeichnis gewinnt die niedrigere Stufe, bei zwei PNG die größere Größe", () => {
    const dir = [
      `${ICONS}/Papirus/128x128/apps/zen.png`,
      `${ICONS}/Papirus/scalable/apps/zen.svg`,
      `${ICONS}/Adwaita/scalable/apps/zen.svg`,
      `${ICONS}/HighContrast/scalable/apps/zen.svg`,
      `${ICONS}/Adwaita/48x48/apps/karte.png`,
      `${ICONS}/Adwaita/256x256/apps/karte.png`,
      `${ICONS}/Adwaita/128x128@2x/apps/karte.png`,
    ];
    expect(indexIcons([dir]).get("zen")).toBe(`${ICONS}/Adwaita/scalable/apps/zen.svg`);
    expect(indexIcons([dir]).get("karte")).toBe(`${ICONS}/Adwaita/256x256/apps/karte.png`);
  });

  it("Namen ohne Punkt und Dateien ohne Verzeichnis(tiefe) bleiben, wie sie sind", () => {
    expect(indexIcons([["/pixmaps/zen.svg"], ["/pixmaps/symbol"]]).get("symbol")).toBeUndefined();
    expect(indexIcons([["/pixmaps/symbol.png"]]).get("symbol")).toBe("/pixmaps/symbol.png");
  });
});

describe("was das Verzeichnis des Starters führt", () => {
  it("Symbole von Apps und Geräten überall im Baum, das allgemeine Programmsymbol nur unter mimetypes", () => {
    expect(isIndexedIcon("/icons/hicolor/256x256/apps/zen.png")).toBe(true);
    expect(isIndexedIcon("/icons/Adwaita/22x22/devices/printer.png")).toBe(true);
    expect(isIndexedIcon("/icons/Adwaita/48x48/mimetypes/application-x-executable.png")).toBe(true);
    expect(isIndexedIcon("/icons/Adwaita/22x22/places/network-server.png")).toBe(false);
    expect(isIndexedIcon("/icons/Adwaita/symbolic/actions/zoom.svg")).toBe(false);
    expect(isIndexedIcon("/icons/Adwaita/48x48/mimetypes/text-x-generic.png")).toBe(false);
  });
});

describe("resolveIconPath", () => {
  const indexed = new Map([["zen", "/icons/zen.svg"], ["application-x-executable", "/icons/ausfuehren.png"]]);
  const themed = new Map([["netz", "/icons/places/netz.png"], ["zen", "/icons/actions/zen.svg"]]);

  it("ein absoluter Pfad aus Icon= gilt, wie er ist; ein Name sucht erst Apps und Geräte, dann den Rest des Themas, dann das allgemeine Symbol", () => {
    expect(resolveIconPath("/opt/zen/logo.svg", indexed, themed)).toBe("/opt/zen/logo.svg");
    expect(resolveIconPath("zen", indexed, themed)).toBe("/icons/zen.svg");
    expect(resolveIconPath("netz", indexed, themed)).toBe("/icons/places/netz.png");
    expect(resolveIconPath("fehlt", indexed, themed)).toBe("/icons/ausfuehren.png");
    expect(resolveIconPath(null, indexed, themed)).toBe("/icons/ausfuehren.png");
    expect(resolveIconPath("fehlt", new Map(), new Map())).toBeNull();
  });
});

describe("imageMime", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);

  it("erkennt PNG, JPEG, GIF, WebP, SVG und ICO an den ersten Bytes — und nichts sonst", () => {
    expect(imageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe("image/png");
    expect(imageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(imageMime(bytes("GIF89a"))).toBe("image/gif");
    expect(imageMime(bytes("RIFF....WEBPVP8 "))).toBe("image/webp");
    expect(imageMime(bytes('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg">'))).toBe("image/svg+xml");
    // Am Rechner des Nutzers: „magic-keys“ verweist auf eine ICO-Datei. Ein Behälter mit Bildern ist eines; ein Cursor (Art 2) und ein leerer Behälter sind keins.
    expect(imageMime(new Uint8Array([0x00, 0x00, 0x01, 0x00, 0x08, 0x00]))).toBe("image/x-icon");
    expect(imageMime(new Uint8Array([0x00, 0x00, 0x02, 0x00, 0x01, 0x00]))).toBeNull();
    expect(imageMime(new Uint8Array([0x00, 0x00, 0x01, 0x00, 0x00, 0x00]))).toBeNull();
    expect(imageMime(bytes("kein Bild"))).toBeNull();
    expect(imageMime(new Uint8Array([0x89, 0x50]))).toBeNull();
  });
});
