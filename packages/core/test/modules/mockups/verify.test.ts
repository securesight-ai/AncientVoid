import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listMockups, renderCheck, verifyMockup, type BrowserLauncher } from "../../../src/index.ts";

let root: string;
const dir = (...p: string[]) => join(root, "docs", "mockups", ...p);

const GOOD = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Start</title></head><body><main><h1>Titel</h1><button type="button" style="min-height:44px;min-width:44px">Los</button></main></body></html>`;
const BAD = `<!doctype html><html><head><meta charset="utf-8"></head><body><img src="a.png"><p>98 %</p></body></html>`;

async function satz(html: string, extra: Record<string, unknown> = {}): Promise<void> {
  await mkdir(dir("satz", "screens"), { recursive: true });
  await writeFile(
    dir("satz", "design-plan.json"),
    JSON.stringify({ schema: 1, id: "satz", title: "T", created: "2026-12-05T10:00:00.000Z", brief: { goal: "Z" }, screens: [{ id: "start", title: "Start", files: [{ fidelity: "lo", path: "screens/start.lo.html" }] }], ...extra }),
  );
  await writeFile(dir("satz", "screens", "start.lo.html"), html);
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "av-verify-"));
});
afterEach(() => rm(root, { recursive: true, force: true }));

const noBrowser: BrowserLauncher = {
  launch: () => Promise.reject(new Error("kein Browser installiert")),
};

describe("verifyMockup (EPIC-P99 T99.10/T99.11)", () => {
  it("schreibt verify/report.json mit Floor-Zahl, die die Liste liest", async () => {
    await satz(BAD);
    const r = await verifyMockup(root, "satz", { now: new Date("2026-12-05T11:00:00Z") });
    expect(r.floorFindings).toBeGreaterThan(0);
    expect(r.render).toMatchObject({ requested: false, ran: false });
    const disk = JSON.parse(await readFile(dir("satz", "verify", "report.json"), "utf8"));
    expect(disk.floorFindings).toBe(r.floorFindings);
    const list = await listMockups(root);
    expect(list[0]?.floorFindings).toBe(r.floorFindings);
  });

  it("sauberer Screen: Floor 0", async () => {
    await satz(GOOD);
    expect((await verifyMockup(root, "satz")).floorFindings).toBe(0);
  });

  it("Reflex-Override mit Begründung wird gezählt, nicht gelöscht", async () => {
    await satz(GOOD.replace("<h1>Titel</h1>", "<h1>Titel</h1><h3>Sprung</h3>"), { gates: { overrides: [{ rule: "reflex.heading-skip", reason: "bewusst" }] } });
    const r = await verifyMockup(root, "satz");
    expect(r.reflexFindings).toBe(0);
    expect(r.screens[0]?.overridden).toBe(1);
    expect(r.screens[0]?.findings.some((f) => f.rule === "reflex.heading-skip" && f.overridden?.reason === "bewusst")).toBe(true);
  });

  it("Render verlangt, Browser fehlt: sichtbarer Grund, kein stilles Grün", async () => {
    await satz(GOOD);
    const r = await verifyMockup(root, "satz", { render: true, launcher: noBrowser });
    expect(r.render).toMatchObject({ requested: true, ran: false });
    expect(r.render.reason).toMatch(/Browser nicht startbar/);
  });

  it("Datei im Plan fehlt: Floor-Befund statt Absturz", async () => {
    await satz(GOOD);
    await rm(dir("satz", "screens", "start.lo.html"));
    const r = await verifyMockup(root, "satz");
    expect(r.floorFindings).toBe(1);
    expect(r.screens[0]?.findings[0]?.rule).toBe("verify.file-missing");
  });
});

describe("renderCheck mit echtem Browser", () => {
  it("findet Überlauf bei 360 px und prüft fünf Breiten; ohne Browser bleibt ran=false", async (ctx) => {
    const r = await renderCheck([{ key: "a", html: `<!doctype html><html lang="de"><body><div style="width:900px;height:10px"></div><button style="width:20px;height:20px">x</button></body></html>` }]);
    if (!r.ran) return ctx.skip();
    expect(r.widths).toEqual([360, 390, 820, 1180, 1440]);
    const over = r.findings.find((f) => f.rule === "render.overflow");
    expect(over?.message).toMatch(/bei 360, 390, 820 px/);
    expect(r.findings.some((f) => f.rule === "render.tap-size")).toBe(true);
    const clean = await renderCheck([{ key: "b", html: GOOD }]);
    expect(clean.findings.filter((f) => f.tier === "floor")).toEqual([]);
  }, 60000);
});
