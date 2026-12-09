import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MOCKUP_COMMANDS, slugOk } from "../src/mockups.ts";
import { mockupCommand } from "../../hub/src/composition/mockups.ts";

const repo = resolve(import.meta.dirname, "..", "..", "..");
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "av-mockup-cli-"));
  await mkdir(join(dir, "docs", "mockups"), { recursive: true });
  await cp(join(repo, "docs", "mockups", "_template"), join(dir, "docs", "mockups", "_template"), { recursive: true });
  await cp(join(repo, "docs", "mockups", "_kit"), join(dir, "docs", "mockups", "_kit"), { recursive: true });
});
afterEach(() => rm(dir, { recursive: true, force: true }));

async function run(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out = new PassThrough();
  const err = new PassThrough();
  const text = ["", ""];
  out.on("data", (c: Buffer) => (text[0] += c.toString()));
  err.on("data", (c: Buffer) => (text[1] += c.toString()));
  const code = await mockupCommand(args, { out, err, cwd: dir, now: () => new Date("2026-12-05T10:00:00.000Z") });
  return { code, out: text[0]!, err: text[1]! };
}

describe("hubctl mockup (EPIC-P99 T99.8)", () => {
  it("new legt den Satz aus der Vorlage an, validate ist danach grün", async () => {
    const r = await run("new", "session-karte", "--goal", "Karte neu ordnen", "--json");
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({ schema: 1, ok: true, id: "2026-12-05_session-karte" });
    const plan = JSON.parse(await readFile(join(dir, "docs", "mockups", "2026-12-05_session-karte", "design-plan.json"), "utf8")) as { id: string; brief: { goal: string } };
    expect(plan.id).toBe("2026-12-05_session-karte");
    expect(plan.brief.goal).toBe("Karte neu ordnen");
    const v = await run("validate", "--json");
    expect(JSON.parse(v.out)).toMatchObject({ ok: true });
    expect(v.code).toBe(0);
  });

  it("new lehnt ungültigen Slug, fehlendes Ziel und Doppelanlage ab", async () => {
    expect((await run("new", "Böse Name", "--goal", "x")).code).toBe(1);
    expect((await run("new", "ok-slug")).code).toBe(1);
    await run("new", "ok-slug", "--goal", "x");
    expect((await run("new", "ok-slug", "--goal", "x")).code).toBe(1);
    expect(slugOk("a-1")).toBe(true);
    expect(slugOk("-a")).toBe(false);
  });

  it("validate meldet fehlende Dateien, kaputte Pläne und gibt Exit 1", async () => {
    await run("new", "satz", "--goal", "x");
    await rm(join(dir, "docs", "mockups", "2026-12-05_satz", "screens", "start.lo.html"));
    await mkdir(join(dir, "docs", "mockups", "kaputt"), { recursive: true });
    await writeFile(join(dir, "docs", "mockups", "kaputt", "design-plan.json"), "{ nope");
    const r = await run("validate", "--json");
    expect(r.code).toBe(1);
    const body = JSON.parse(r.out) as { ok: boolean; sets: { id: string; ok: boolean; problems: string[] }[] };
    expect(body.ok).toBe(false);
    expect(body.sets.find((s) => s.id === "2026-12-05_satz")!.problems).toContain("Datei fehlt: screens/start.lo.html");
    expect(body.sets.find((s) => s.id === "kaputt")!.problems[0]).toContain("nicht lesbar");
    const dense = await run("validate", "--dense");
    expect(dense.out.split("\n").filter((l) => l.startsWith("FAIL")).length).toBe(2);
    expect((await run("validate", "gibt-es-nicht")).code).toBe(2);
  });

  it("--dense ist deutlich kürzer als --json", async () => {
    await run("new", "satz", "--goal", "x");
    const json = (await run("validate", "--json")).out;
    const dense = (await run("validate", "--dense")).out;
    expect(dense.length).toBeLessThan(json.length / 3);
  });

  it("verify: Vorlage ist Floor-sauber, ein kaputter Screen gibt Exit 1 und schreibt den Bericht", async () => {
    await run("new", "satz", "--goal", "x");
    const ok = await run("verify", "2026-12-05_satz");
    expect(ok.code).toBe(0);
    expect(ok.out).toContain("floor=0");
    await writeFile(join(dir, "docs", "mockups", "2026-12-05_satz", "screens", "start.lo.html"), "<html><body><img src=a.png></body></html>");
    const bad = await run("verify", "2026-12-05_satz", "--dense");
    expect(bad.code).toBe(1);
    expect(bad.out).toContain("floor.lang");
    const report = JSON.parse(await readFile(join(dir, "docs", "mockups", "2026-12-05_satz", "verify", "report.json"), "utf8")) as { floorFindings: number };
    expect(report.floorFindings).toBeGreaterThan(0);
  });

  it("verify --render meldet entweder Messung oder sichtbar „Render nicht gelaufen“ (nie stilles Grün)", async () => {
    await run("new", "satz", "--goal", "x");
    const r = await run("verify", "2026-12-05_satz", "--render", "--json");
    const j = JSON.parse(r.out) as { ok: boolean; report: { render: { ran: boolean; reason?: string } } };
    if (j.report.render.ran) expect(r.code).toBe(0);
    else {
      expect(r.code).toBe(2);
      expect(j.ok).toBe(false);
      expect(j.report.render.reason).toBeTruthy();
    }
  }, 60000);

  it("verify ohne Kennung oder mit unbekannter Kennung ist ein Fehler", async () => {
    expect((await run("verify")).code).toBe(1);
    expect((await run("verify", "gibts-nicht")).code).toBe(2);
  });

  it("review-brief, review-merge und compare: Durchsicht ohne Baukontext, Floor zählt, Inventar schützt", async () => {
    await run("new", "satz", "--goal", "Ziel X");
    const id = "2026-12-05_satz";
    const brief = await run("review-brief", id);
    expect(brief.code).toBe(0);
    expect(brief.out).toContain("Ziel X");
    expect((await run("review-merge", id, "antwort.txt")).code).toBe(2);
    await run("verify", id);
    await writeFile(join(dir, "antwort.txt"), '```json\n[{"tier":"floor","screen":"start/lo/a","message":"Aktion fehlt"}]\n```');
    const m = await run("review-merge", id, "antwort.txt");
    expect(m.code).toBe(1);
    expect(m.out).toContain("durchsicht floor=1");
    await writeFile(join(dir, "kaputt.txt"), "nur Prosa");
    expect((await run("review-merge", id, "kaputt.txt")).code).toBe(2);
    await writeFile(join(dir, "v.html"), "<h1>A</h1><h2>B</h2>");
    await writeFile(join(dir, "n.html"), "<h1>A</h1>");
    const c = await run("compare", "v.html", "n.html");
    expect(c.code).toBe(1);
    expect(c.out).toContain("headings: „B“");
    expect((await run("compare", "v.html", "v.html")).code).toBe(0);
  });

  it("components: lokale Treffer, nicht eingerichtete Registry sichtbar, --json versioniert", async () => {
    const r = await run("components", "card");
    expect(r.code).toBe(0);
    expect(r.out).toContain("local:wf-card");
    expect(r.out).toContain("Quelle shadcn: nicht eingerichtet");
    const j = JSON.parse((await run("components", "--json")).out) as { schema: number; results: unknown[]; sources: { id: string }[] };
    expect(j.schema).toBe(1);
    expect(j.sources.map((s) => s.id)).toContain("local");
  });

  it("manifest listet jeden Befehl versioniert", async () => {
    const r = await run("manifest", "--json");
    const m = JSON.parse(r.out) as { schema: number; planSchema: number; commands: { name: string }[] };
    expect(m.schema).toBe(1);
    expect(m.planSchema).toBe(1);
    expect(m.commands.map((c) => c.name)).toEqual(MOCKUP_COMMANDS.map((c) => c.name));
    expect(m.commands.map((c) => c.name)).toEqual(["new", "validate", "verify", "review-brief", "review-merge", "compare", "components", "manifest", "doctor"]);
  });

  it("doctor findet fehlende Teile und ist im echten Repo grün", async () => {
    const bad = await run("doctor", "--json");
    expect(bad.code).toBe(1);
    const real = await mockupCommand(["doctor", "--json", "--project", repo], { out: new PassThrough(), err: new PassThrough(), cwd: repo, now: () => new Date() });
    expect(real).toBe(0);
  });
});
