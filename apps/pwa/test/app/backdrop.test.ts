import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyBackdrop, backdropOn, installBackdrop, subscribeBackdrop } from "../../src/app/backdrop.ts";

/** EPIC-P128 T128.15 (AC-P128-13): ab Werk an, jeder Schalter entfernt nur seine Ebene, andere Fenster folgen. */
let store: Map<string, string>;
let attrs: Map<string, string>;
let onStorage: (e: { key: string | null }) => void;
beforeEach(() => {
  store = new Map();
  attrs = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal("document", { documentElement: { setAttribute: (k: string, v: string) => void attrs.set(k, v) } });
  vi.stubGlobal("window", { addEventListener: (_: string, fn: typeof onStorage) => void (onStorage = fn) });
});
afterEach(() => vi.unstubAllGlobals());
const shown = () => [attrs.get("data-bg-cube"), attrs.get("data-bg-gradient")];

it("ist ab Werk an und speichert nur das Aus", () => {
  installBackdrop();
  expect(shown()).toEqual(["on", "on"]);
  applyBackdrop("cube", false);
  expect(shown()).toEqual(["off", "on"]);
  expect([...store]).toEqual([["ancientvoid.bgCube", "0"]]);
  applyBackdrop("cube", true);
  expect(store.size).toBe(0);
  applyBackdrop("gradient", false);
  expect(shown()).toEqual(["on", "off"]);
});

it("nur „0“ heißt aus; ein Wechsel in einem anderen Fenster gilt auch hier", () => {
  store.set("ancientvoid.bgCube", "quatsch");
  expect(backdropOn("cube")).toBe(true);
  installBackdrop();
  const seen = vi.fn();
  const off = subscribeBackdrop(seen);
  store.set("ancientvoid.bgGradient", "0");
  onStorage({ key: "ancientvoid.theme" });
  expect(seen).not.toHaveBeenCalled();
  onStorage({ key: "ancientvoid.bgGradient" });
  expect(shown()).toEqual(["on", "off"]);
  expect(seen).toHaveBeenCalledOnce();
  off();
});

/** Der hellste (dunkles Thema) bzw. dunkelste Fleck der Ebene: beide Verläufe und der Würfel mit voller Maske übereinander. */
it("Text behält 4,5 : 1 über der stärksten Stelle, in beiden Themen und direkt auf dem Grund", () => {
  const css = readFileSync(join(import.meta.dirname, "../../src/app/styles/00-tokens.css"), "utf8");
  const block = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split("\n}")[0]!;
  const [dark, light] = [block(":root"), block('[data-theme="light"]')];
  const token = (name: string, theme: string): string => {
    const value = (new RegExp(`--${name}: ([^;]+);`).exec(theme) ?? new RegExp(`--${name}: ([^;]+);`).exec(dark))![1]!;
    const ref = /^var\(--([\w-]+)\)$/.exec(value)?.[1];
    return ref ? token(ref, theme) : value;
  };
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const over = (base: number[], top: number[], share: number) => base.map((c, i) => c * (1 - share) + top[i]! * share);
  const luminance = (c: number[]) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const ratio = (a: number[], b: number[]) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };
  for (const [name, theme] of [["dunkel", dark], ["hell", light]] as const) {
    const accent = rgb(token("accent", theme));
    const percent = (key: string) => parseFloat(token(key, theme)) / 100;
    expect(percent("backdrop-warm")).toBeLessThanOrEqual(0.1);
    expect(percent("backdrop-cool")).toBeLessThanOrEqual(0.05);
    expect(parseFloat(token("backdrop-cube", theme))).toBeLessThanOrEqual(0.09);
    let ground = over(rgb(token("bg", theme)), accent, percent("backdrop-warm"));
    ground = over(ground, rgb(token("backdrop-cool-color", theme)), percent("backdrop-cool"));
    ground = over(ground, accent, parseFloat(token("backdrop-cube", theme)));
    for (const text of ["fg", "fg-dim"]) expect(ratio(rgb(token(text, theme)), ground), `${name}: --${text}`).toBeGreaterThanOrEqual(4.5);
  }
});
