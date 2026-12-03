import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Writable } from "node:stream";
import { MOCKUP_SCHEMA_VERSION, MockupId } from "@ancientvoid/contracts";
import { MockupError, inventoryLoss, inventoryOf, listMockups, mergeReview, missingScreenFiles, mockupsDir, readMockup, reviewBriefFor, searchComponents, verifyMockup } from "@ancientvoid/core";

/**
 * EPIC-P99 (ADR-0144) T99.8: `hubctl mockup` — lokal, ohne Hub und Token. Jede Ausgabe mit `--json` ist
 * versioniert (`schema`) und sprachneutral; `--dense` ist die kurze Textform für Agenten (Kontext sparen).
 * Exit 0/1/2 = ok/Befund/Fehler (Skript-Skill-Muster).
 */
const MOCKUP_CLI_SCHEMA = 1;

export interface MockupIo {
  out: Writable;
  err: Writable;
  cwd: string;
  now: () => Date;
}

interface CommandInfo {
  name: string;
  summary: string;
  args: string[];
  flags: string[];
  exit: string;
}

export const MOCKUP_COMMANDS: readonly CommandInfo[] = [
  { name: "new", summary: "Legt docs/mockups/<datum>_<slug>/ aus der Vorlage an", args: ["<slug>"], flags: ["--goal <text>", "--title <text>", "--project <dir>", "--json"], exit: "0 angelegt · 1 existiert/ungültig · 2 Fehler" },
  { name: "validate", summary: "Prüft Plan (Schema, Verweise) und Dateien eines Satzes oder aller Sätze", args: ["[<id>]"], flags: ["--project <dir>", "--json", "--dense"], exit: "0 gültig · 1 Befund · 2 Fehler" },
  { name: "verify", summary: "Statische Gates (Floor/Reflex/Finish) und mit --render die Messung an fünf Breiten; schreibt verify/report.json", args: ["<id>"], flags: ["--render", "--project <dir>", "--json", "--dense"], exit: "0 Floor sauber · 1 Floor-Befund · 2 Fehler oder Render verlangt, aber nicht gelaufen" },
  { name: "review-brief", summary: "Gibt den Auftragstext für die frische Durchsicht aus (nur Plan, Screens, Katalog — kein Baukontext)", args: ["<id>"], flags: ["--project <dir>"], exit: "0 · 2 Fehler" },
  { name: "review-merge", summary: "Liest die Antwort der Durchsicht (Datei) und trägt Befunde in verify/report.json ein; Floor zählt mit", args: ["<id>", "<antwort-datei>"], flags: ["--project <dir>", "--json"], exit: "0 sauber · 1 Floor-Befund · 2 Fehler/unlesbar" },
  { name: "compare", summary: "Inventar-Schutz: Überschriften, Links, Felder, Handler vorher/nachher", args: ["<vorher.html>", "<nachher.html>"], flags: ["--json"], exit: "0 nichts verloren · 1 Verlust · 2 Fehler" },
  { name: "components", summary: "Sucht Komponenten in lokaler Quelle und eingerichteten Registries (docs/mockups/components.json); Ausfälle stehen in sources", args: ["[<text>]"], flags: ["--framework <name>", "--project <dir>", "--json"], exit: "0 · 2 Fehler" },
  { name: "manifest", summary: "Beschreibt alle Befehle maschinenlesbar", args: [], flags: ["--json"], exit: "0" },
  { name: "doctor", summary: "Prüft, ob Baukasten, Vorlage, Skill und Doku zusammenpassen", args: [], flags: ["--project <dir>", "--json"], exit: "0 ok · 1 Befund" },
];

function takeFlag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const v = args[i + 1];
  args.splice(i, v === undefined || v.startsWith("--") ? 1 : 2);
  return v !== undefined && !v.startsWith("--") ? v : "";
}
const hasFlag = (args: string[], name: string): boolean => {
  const i = args.indexOf(name);
  if (i === -1) return false;
  args.splice(i, 1);
  return true;
};
const print = (w: Writable, value: unknown): void => void w.write(`${typeof value === "string" ? value : JSON.stringify(value, null, 2)}\n`);

export const slugOk = (s: string): boolean => /^[a-z0-9][a-z0-9-]{0,60}$/.test(s);

async function exists(p: string): Promise<boolean> {
  return stat(p).then(() => true, () => false);
}

async function copyDir(from: string, to: string, subst: Record<string, string>): Promise<void> {
  await mkdir(to, { recursive: true });
  for (const e of await readdir(from, { withFileTypes: true })) {
    const src = join(from, e.name);
    const dst = join(to, e.name);
    if (e.isDirectory()) await copyDir(src, dst, subst);
    else if (e.isFile()) {
      let text = await readFile(src, "utf8");
      for (const [k, v] of Object.entries(subst)) text = text.split(k).join(v);
      await writeFile(dst, text, "utf8");
    }
  }
}

export async function mockupCommand(argv: string[], io: MockupIo = { out: process.stdout, err: process.stderr, cwd: process.cwd(), now: () => new Date() }): Promise<number> {
  const args = [...argv];
  const sub = args.shift();
  const json = hasFlag(args, "--json");
  const dense = hasFlag(args, "--dense");
  const root = resolve(io.cwd, takeFlag(args, "--project") ?? ".");
  const fail = (msg: string, code = 2): number => {
    if (json) print(io.out, { schema: MOCKUP_CLI_SCHEMA, ok: false, error: msg });
    else print(io.err, `hubctl mockup: ${msg}`);
    return code;
  };

  switch (sub) {
    case "manifest": {
      print(io.out, { schema: MOCKUP_CLI_SCHEMA, planSchema: MOCKUP_SCHEMA_VERSION, command: "hubctl mockup", commands: MOCKUP_COMMANDS });
      return 0;
    }
    case "new": {
      const goal = takeFlag(args, "--goal") ?? "";
      const title = takeFlag(args, "--title");
      const slug = args[0] ?? "";
      if (!slugOk(slug)) return fail("slug fehlt oder ist ungültig (a–z, 0–9, -)", 1);
      if (!goal.trim()) return fail("--goal <text> ist Pflicht (Ziel des Screens)", 1);
      const now = io.now();
      const id = `${now.toISOString().slice(0, 10)}_${slug}`;
      if (!MockupId.safeParse(id).success) return fail(`ungültige Kennung ${id}`, 1);
      const template = join(mockupsDir(root), "_template");
      if (!(await exists(template))) return fail(`Vorlage fehlt: ${template}`);
      const target = join(mockupsDir(root), id);
      if (await exists(target)) return fail(`existiert bereits: docs/mockups/${id}`, 1);
      await copyDir(template, target, { __ID__: id, __TITLE__: title?.trim() || slug, __GOAL__: goal.trim(), __CREATED__: now.toISOString() });
      const created = { schema: MOCKUP_CLI_SCHEMA, ok: true, id, path: `docs/mockups/${id}`, next: `hubctl mockup validate ${id}` };
      if (json) print(io.out, created);
      else print(io.out, `angelegt: docs/mockups/${id}`);
      return 0;
    }
    case "validate": {
      const id = args[0];
      const sets = id ? [(await readMockup(root, id).catch(() => null))?.summary] : (await listMockups(root)).filter((s) => s.status !== "single");
      if (id && !sets[0]) return fail(`unbekannter Entwurf: ${id}`);
      const results: { id: string; ok: boolean; problems: string[]; unknownFields: string[] }[] = [];
      for (const s of sets) {
        if (!s) continue;
        const problems = [...s.problems];
        const detail = s.status === "invalid" ? null : await readMockup(root, s.id);
        if (detail?.plan) problems.push(...(await missingScreenFiles(root, s.id, detail.plan)).map((f) => `Datei fehlt: ${f}`));
        results.push({ id: s.id, ok: problems.length === 0, problems, unknownFields: s.unknownFields });
      }
      const ok = results.every((r) => r.ok);
      if (json) print(io.out, { schema: MOCKUP_CLI_SCHEMA, ok, sets: results });
      else if (dense) print(io.out, results.map((r) => `${r.ok ? "ok" : "FAIL"} ${r.id}${r.problems.length ? ` | ${r.problems.join(" | ")}` : ""}`).join("\n") || "keine Entwürfe");
      else {
        for (const r of results) print(io.out, `${r.ok ? "gültig " : "FEHLER "} ${r.id}${r.unknownFields.length ? `  (unbekannte Felder: ${r.unknownFields.join(", ")})` : ""}`);
        for (const r of results) for (const p of r.problems) print(io.out, `  - ${r.id}: ${p}`);
        if (results.length === 0) print(io.out, "keine Entwürfe");
      }
      return ok ? 0 : 1;
    }
    case "verify": {
      const id = args[0];
      if (!id) return fail("verify braucht eine Entwurfs-Kennung", 1);
      const render = hasFlag(args, "--render");
      let r;
      try {
        r = await verifyMockup(root, id, { render, now: io.now() });
      } catch (e) {
        return fail(e instanceof MockupError ? e.message : `Prüfung fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
      }
      const renderMissing = render && !r.render.ran;
      const ok = r.floorFindings === 0 && !renderMissing;
      if (json) print(io.out, { schema: MOCKUP_CLI_SCHEMA, ok, report: r });
      else {
        const line = `${ok ? "ok" : "BEFUND"} ${id} floor=${r.floorFindings} reflex=${r.reflexFindings} finish=${r.finishFindings}${renderMissing ? " render=NICHT-GELAUFEN" : render ? ` render=${r.render.durationMs}ms` : ""}`;
        print(io.out, line);
        if (renderMissing) print(io.out, `Render nicht gelaufen: ${r.render.reason ?? "unbekannt"} — kein Grün ohne Messung.`);
        if (!dense) {
          for (const sc of r.screens) {
            for (const f of sc.findings.filter((x) => !x.overridden && (x.tier === "floor" || x.tier === "reflex"))) print(io.out, `  ${f.tier.padEnd(6)} ${sc.key}  ${f.rule}: ${f.message}${f.at ? ` [${f.at}]` : ""}`);
          }
        } else {
          for (const sc of r.screens) for (const f of sc.findings.filter((x) => !x.overridden && x.tier === "floor")) print(io.out, `${sc.key} ${f.rule}`);
        }
      }
      return renderMissing ? 2 : r.floorFindings > 0 ? 1 : 0;
    }
    case "review-brief": {
      const id = args[0];
      if (!id) return fail("review-brief braucht eine Entwurfs-Kennung", 1);
      try {
        print(io.out, await reviewBriefFor(root, id));
        return 0;
      } catch (e) {
        return fail(e instanceof MockupError ? e.message : `fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    case "review-merge": {
      const [id, file] = args;
      if (!id || !file) return fail("review-merge braucht <id> und <antwort-datei>", 1);
      try {
        const r = await mergeReview(root, id, await readFile(resolve(io.cwd, file), "utf8"), io.now());
        if (r.unreadable) return fail("Antwort enthält kein lesbares JSON-Array — nichts eingetragen");
        const rev = r.report.review;
        if (json) print(io.out, { schema: MOCKUP_CLI_SCHEMA, ok: r.report.floorFindings === 0, review: rev, rejected: r.rejected });
        else print(io.out, `${r.report.floorFindings === 0 ? "ok" : "BEFUND"} ${id} durchsicht floor=${rev?.floor ?? 0} reflex=${rev?.reflex ?? 0} finish=${rev?.finish ?? 0}${r.rejected ? ` abgelehnt=${r.rejected}` : ""}`);
        return r.report.floorFindings === 0 ? 0 : 1;
      } catch (e) {
        return fail(e instanceof MockupError ? e.message : `fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    case "compare": {
      const [a, b] = args;
      if (!a || !b) return fail("compare braucht <vorher.html> und <nachher.html>", 1);
      let loss: string[];
      try {
        loss = inventoryLoss(inventoryOf(await readFile(resolve(io.cwd, a), "utf8")), inventoryOf(await readFile(resolve(io.cwd, b), "utf8")));
      } catch (e) {
        return fail(`Datei nicht lesbar: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (json) print(io.out, { schema: MOCKUP_CLI_SCHEMA, ok: loss.length === 0, loss });
      else print(io.out, loss.length === 0 ? "ok nichts verloren" : ["VERLUST", ...loss.map((l) => `  - ${l}`)].join("\n"));
      return loss.length === 0 ? 0 : 1;
    }
    case "components": {
      const framework = takeFlag(args, "--framework");
      const r = await searchComponents(root, { text: args.join(" "), ...(framework ? { framework } : {}) });
      if (json) print(io.out, { schema: MOCKUP_CLI_SCHEMA, ok: true, ...r });
      else {
        for (const c of r.results) print(io.out, `${c.ref.source}:${c.ref.name}${c.framework ? ` [${c.framework}]` : ""}${c.license ? ` (${c.license})` : " (Lizenz unbekannt)"} — ${c.title || c.description}`);
        for (const s of r.sources.filter((x) => !x.ok)) print(io.out, `Quelle ${s.id}: ${s.note ?? "ohne Angabe"}`);
        if (r.results.length === 0) print(io.out, "keine Treffer");
      }
      return 0;
    }
    case "doctor": {
      const need = [
        "docs/mockups/_kit/wire.css",
        "docs/mockups/_template/design-plan.json",
        "docs/mockups/_template/screens/start.lo.html",
        ".claude/skills/mockup/SKILL.md",
        ".claude/skills/mockup/stages/intake.md",
        ".claude/skills/mockup/stages/direction.md",
        ".claude/skills/mockup/stages/anatomy.md",
        ".claude/skills/mockup/stages/build.md",
        ".claude/skills/mockup/stages/verify.md",
        ".claude/skills/mockup/stages/polish.md",
        "docs/mockup-werkstatt.md",
        "docs/adr/0144-mockup-werkstatt.md",
      ];
      const checks: { path: string; ok: boolean }[] = [];
      for (const p of need) checks.push({ path: p, ok: await exists(join(root, p)) });
      const ok = checks.every((c) => c.ok);
      if (json) print(io.out, { schema: MOCKUP_CLI_SCHEMA, ok, checks });
      else {
        for (const c of checks.filter((x) => !x.ok)) print(io.out, `fehlt: ${c.path}`);
        print(io.out, ok ? "doctor: ok" : "doctor: Befund");
      }
      return ok ? 0 : 1;
    }
    default:
      print(io.err, `hubctl mockup new|validate|verify|review-brief|review-merge|compare|components|manifest|doctor — siehe: hubctl mockup manifest`);
      return sub === undefined ? 1 : 2;
  }
}
