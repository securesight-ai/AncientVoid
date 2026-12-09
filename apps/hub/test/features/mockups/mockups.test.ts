import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MockupError, decideMockup, listMockups, readMockup, resolveMockupFile } from "../../../src/features/mockups/infrastructure/store.ts";
import { mockupCsp, renderMockupHtml } from "../../../src/features/mockups/infrastructure/render.ts";

let root: string;
const dir = (...p: string[]) => join(root, "docs", "mockups", ...p);

const plan = (teil: Record<string, unknown> = {}) => ({
  schema: 1,
  id: "satz",
  title: "Testsatz",
  created: "2026-12-05T10:00:00.000Z",
  brief: { goal: "Ziel" },
  screens: [{ id: "start", title: "Start", files: [{ fidelity: "lo", path: "screens/start.lo.html" }, { fidelity: "lo", variant: "b", path: "screens/start.b.lo.html" }] }],
  ...teil,
});

async function satz(id = "satz", p: unknown = plan()): Promise<void> {
  await mkdir(dir(id, "screens"), { recursive: true });
  await writeFile(dir(id, "design-plan.json"), JSON.stringify(p));
  await writeFile(dir(id, "screens", "start.lo.html"), `<!doctype html><html><head><link rel="stylesheet" href="../../_kit/wire.css"></head><body><img src="logo.png"><script src="../../_kit/wire.js"></script><a href="https://boese.example">x</a></body></html>`);
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "av-mockups-"));
  await mkdir(dir("_kit"), { recursive: true });
  await writeFile(dir("_kit", "wire.css"), "body{color:red}");
  await writeFile(dir("_kit", "wire.js"), "window.x=1");
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("listMockups (EPIC-P99 T99.2)", () => {
  it("fehlendes Verzeichnis ist eine leere Liste", async () => {
    await rm(dir(), { recursive: true });
    expect(await listMockups(root)).toEqual([]);
  });

  it("zeigt gültige Sätze, kaputte mit Fehlertext und Einzeldateien als single — _kit nie (AC-P99-1)", async () => {
    await satz();
    await mkdir(dir("kaputt"), { recursive: true });
    await writeFile(dir("kaputt", "design-plan.json"), "{ nicht json");
    await mkdir(dir("ohne-plan"), { recursive: true });
    await mkdir(dir("falsch"), { recursive: true });
    await writeFile(dir("falsch", "design-plan.json"), JSON.stringify({ schema: 1 }));
    await writeFile(dir("2026-12-01_alt.html"), "<p>alt</p>");
    await writeFile(dir("notiz.md"), "x");
    const sets = await listMockups(root);
    const byId = Object.fromEntries(sets.map((s) => [s.id, s]));
    expect(Object.keys(byId).sort()).toEqual(["2026-12-01_alt.html", "falsch", "kaputt", "ohne-plan", "satz"]);
    expect(byId.satz).toMatchObject({ status: "ok", title: "Testsatz", screens: 1, variants: 2, fidelities: ["lo"], decided: false });
    expect(byId.kaputt!.status).toBe("invalid");
    expect(byId.kaputt!.problems[0]).toContain("nicht lesbar");
    expect(byId["ohne-plan"]!.problems).toEqual(["design-plan.json fehlt"]);
    expect(byId.falsch!.problems.join(" ")).toContain("brief");
    expect(byId["2026-12-01_alt.html"]!.status).toBe("single");
  });

  it("macht unbekannte Felder und Verweisfehler sichtbar, verwirft nichts still", async () => {
    await satz("zukunft", plan({ id: "zukunft", neu: true, flow: [{ from: "start", to: "weg", trigger: "t" }] }));
    const s = (await listMockups(root)).find((x) => x.id === "zukunft")!;
    expect(s.status).toBe("invalid");
    expect(s.unknownFields).toEqual(["neu"]);
    expect(s.problems.join(" ")).toContain("weg");
  });

  it("übernimmt Floor-Befunde aus verify/report.json", async () => {
    await satz();
    await mkdir(dir("satz", "verify"), { recursive: true });
    await writeFile(dir("satz", "verify", "report.json"), JSON.stringify({ floorFindings: 3 }));
    expect((await readMockup(root, "satz")).summary.floorFindings).toBe(3);
  });
});

describe("resolveMockupFile — Grenzen (AC-P99-5)", () => {
  it("lehnt Pfad-Flucht, Backslash, absolute Pfade, fremde Endungen ab", async () => {
    await satz();
    for (const rel of ["../x.html", "satz/../../x.html", "/etc/passwd", "satz\\a.html", "satz/design-plan.exe", "satz/screens", "", "satz/a\0.html"]) {
      await expect(resolveMockupFile(root, rel), rel).rejects.toBeInstanceOf(MockupError);
    }
    await expect(resolveMockupFile(root, "satz/screens/start.lo.html")).resolves.toMatchObject({ type: "text/html; charset=utf-8" });
  });

  it("folgt keinem Symlink nach draußen", async () => {
    await satz();
    const draussen = await mkdtemp(join(tmpdir(), "av-draussen-"));
    await writeFile(join(draussen, "geheim.html"), "geheim");
    await symlink(join(draussen, "geheim.html"), dir("satz", "screens", "link.html"));
    await expect(resolveMockupFile(root, "satz/screens/link.html")).rejects.toMatchObject({ code: "not_found" });
    await rm(draussen, { recursive: true, force: true });
  });
});

describe("renderMockupHtml — selbstenthaltend, ohne Netz (ADR-0144 §5)", () => {
  it("bettet Kit-Stil und Bild ein, stellt die CSP voran, meldet Unauflösbares", async () => {
    await satz();
    const r = await renderMockupHtml(root, "satz/screens/start.lo.html", false);
    expect(r.html).toContain("body{color:red}");
    expect(r.html).toContain("Content-Security-Policy");
    expect(r.html).toContain('<base href="about:srcdoc">');
    expect(r.html).toContain(mockupCsp(false));
    expect(r.html).not.toContain("wire.js");
    expect(r.html).toContain("https://boese.example");
    expect(r.unresolved.some((u) => u.includes("logo.png"))).toBe(true);
    expect(r.unresolved.some((u) => u.includes("interactive"))).toBe(true);
    expect(mockupCsp(false)).toContain("script-src 'none'");
    expect(mockupCsp(false)).toContain("default-src 'none'");
  });

  it("bettet Skripte nur im Prototyp-Modus ein und bettet vorhandene Bilder als data: ein", async () => {
    await satz();
    await writeFile(dir("satz", "screens", "logo.png"), Buffer.from("89504e470d0a1a0a", "hex"));
    const r = await renderMockupHtml(root, "satz/screens/start.lo.html", true);
    expect(r.html).toContain("window.x=1");
    expect(r.html).toContain("data:image/png;base64,");
    expect(r.unresolved).toEqual(["https://boese.example (Link gesperrt)"]);
    expect(mockupCsp(true)).toContain("script-src 'unsafe-inline'");
  });
});

describe("renderMockupHtml — Navigation gesperrt (T99.9a, AC-P99-11a)", () => {
  it("Links nach außen und Refresh-Weiterleitungen verlieren ihr Ziel, Anker bleiben", async () => {
    await satz();
    await writeFile(dir("satz", "screens", "nav.lo.html"), `<html><head><meta http-equiv="refresh" content="0;url=https://boese.example"></head><body><a href="https://boese.example/x" class="a">außen</a><a href="seite-b.html">rel</a><a href="#oben">anker</a><button data-flow="weiter">Weiter</button></body></html>`);
    const r = await renderMockupHtml(root, "satz/screens/nav.lo.html", true);
    expect(r.html).not.toMatch(/\shref="https?:/);
    expect(r.html).not.toContain('http-equiv="refresh"');
    expect(r.html).toContain('href="#oben"');
    expect(r.html).toContain('data-flow="weiter"');
    expect(r.html.match(/href="#" data-blocked-href=/g)).toHaveLength(2);
    expect(r.unresolved.filter((u) => u.includes("Link gesperrt"))).toHaveLength(2);
  });
});

describe("decideMockup (AC-P99-6)", () => {
  it("schreibt die Entscheidung, behält unbekannte Felder, ist aus der Datei rekonstruierbar", async () => {
    await satz("satz", plan({ zukunft: 1 }));
    const now = new Date("2026-12-06T09:00:00.000Z");
    await decideMockup(root, "satz", { variants: { start: "b" }, reason: "klarer" }, now);
    const raw = JSON.parse(await readFile(dir("satz", "design-plan.json"), "utf8"));
    expect(raw.zukunft).toBe(1);
    expect(raw.decision).toEqual({ variants: { start: "b" }, decidedAt: now.toISOString(), reason: "klarer" });
    expect((await readMockup(root, "satz")).summary.decided).toBe(true);
  });

  it("lehnt unbekannte Screens und Varianten ab und ändert nichts", async () => {
    await satz();
    const vorher = await readFile(dir("satz", "design-plan.json"), "utf8");
    await expect(decideMockup(root, "satz", { variants: { weg: "a" } })).rejects.toMatchObject({ code: "invalid" });
    await expect(decideMockup(root, "satz", { variants: { start: "z" } })).rejects.toMatchObject({ code: "invalid" });
    await expect(decideMockup(root, "nix", { variants: {} })).rejects.toMatchObject({ code: "not_found" });
    expect(await readFile(dir("satz", "design-plan.json"), "utf8")).toBe(vorher);
  });
});
