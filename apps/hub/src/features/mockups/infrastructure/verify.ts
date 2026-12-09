import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readMockup, MockupError, mockupsDir } from "./store.ts";
import { renderMockupHtml } from "./render.ts";
import { GATE_CATALOG_VERSION, runGates, summarizeFindings, type Finding } from "../domain/gates/index.ts";
import { buildReviewBrief, parseReviewFindings } from "../domain/review.ts";
import { renderCheck, type BrowserLauncher, type RenderCheckResult, type RenderItem } from "../application/render-check.ts";

interface VerifyScreenReport {
  /** `<screen>/<fidelity>/<variant>`. */
  key: string;
  path: string;
  floor: number;
  reflex: number;
  finish: number;
  overridden: number;
  findings: Finding[];
}

export interface VerifyReport {
  schema: 1;
  catalog: number;
  id: string;
  generatedAt: string;
  /** Anzahl nicht überstimmter Floor-Befunde (statisch + Render) — das, was die Seite markiert. */
  floorFindings: number;
  reflexFindings: number;
  finishFindings: number;
  /** Render wurde verlangt/lief: nie ein stilles Grün, wenn nicht gelaufen. */
  /** Floor-Anteil aus Gates und Render, ohne frische Durchsicht (`floorFindings` = base + review.floor). */
  floorBase?: number;
  /** Fresh-Context-Review (T99.12): letzte Stimme bei Floor. */
  review?: { at: string; floor: number; reflex: number; finish: number; rejected: number; findings: Finding[] };
  render: { requested: boolean; ran: boolean; reason?: string; widths: number[]; durationMs: number };
  screens: VerifyScreenReport[];
}

export async function verifyMockup(root: string, id: string, opts: { render?: boolean; now?: Date; launcher?: BrowserLauncher } = {}): Promise<VerifyReport> {
  const detail = await readMockup(root, id);
  if (!detail.plan) throw new MockupError("invalid", `Plan ungültig: ${detail.summary.problems.join("; ") || "unbekannt"}`);
  const plan = detail.plan;
  const screens: VerifyScreenReport[] = [];
  const items: RenderItem[] = [];
  for (const s of plan.screens) {
    for (const f of s.files) {
      const key = `${s.id}/${f.fidelity}/${f.variant}`;
      const rel = `${id}/${f.path}`;
      let html: string;
      try {
        html = await readFile(join(mockupsDir(root), rel), "utf8");
      } catch {
        const finding: Finding = { rule: "verify.file-missing", tier: "floor", title: "Datei fehlt", message: `${f.path} nicht lesbar`, screen: key };
        screens.push({ key, path: f.path, floor: 1, reflex: 0, finish: 0, overridden: 0, findings: [finding] });
        continue;
      }
      const findings = runGates(html, { screen: s.id, overrides: plan.gates.overrides });
      const sum = summarizeFindings(findings);
      screens.push({ key, path: f.path, floor: sum.floor, reflex: sum.reflex, finish: sum.finish, overridden: sum.overridden, findings: findings.map((x) => ({ ...x, screen: key })) });
      if (opts.render) {
        try {
          items.push({ key, html: (await renderMockupHtml(root, `${id}/${f.path}`, plan.interactive)).html });
        } catch {
          items.push({ key, html });
        }
      }
    }
  }
  let render: RenderCheckResult = { ran: false, widths: [], durationMs: 0, findings: [] };
  if (opts.render) {
    render = await renderCheck(items, opts.launcher ? { launcher: opts.launcher } : {});
    for (const f of render.findings) {
      const target = screens.find((x) => x.key === f.screen);
      if (!target) continue;
      const o = f.tier === "reflex" ? plan.gates.overrides.find((x) => x.rule === f.rule && x.reason.trim() && (!x.screen || f.screen?.startsWith(`${x.screen}/`))) : undefined;
      const fin: Finding = o ? { ...f, overridden: { reason: o.reason } } : f;
      target.findings.push(fin);
      if (fin.overridden) target.overridden++;
      else target[f.tier]++;
    }
  }
  const total = (t: "floor" | "reflex" | "finish"): number => screens.reduce((n, s) => n + s[t], 0);
  const report: VerifyReport = {
    schema: 1,
    catalog: GATE_CATALOG_VERSION,
    id,
    generatedAt: (opts.now ?? new Date()).toISOString(),
    floorFindings: total("floor"),
    floorBase: total("floor"),
    reflexFindings: total("reflex"),
    finishFindings: total("finish"),
    render: { requested: !!opts.render, ran: render.ran, ...(render.reason ? { reason: render.reason } : {}), widths: render.widths, durationMs: render.durationMs },
    screens,
  };
  const dir = join(mockupsDir(root), id, "verify");
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `.report.${process.pid}.tmp`);
  await writeFile(tmp, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  await rename(tmp, join(dir, "report.json"));
  return report;
}

/** Trägt die Befunde einer frischen Durchsicht in `verify/report.json` ein; Floor der Durchsicht zählt mit. */
export async function mergeReview(root: string, id: string, answer: string, now: Date = new Date()): Promise<{ report: VerifyReport; rejected: number; unreadable: boolean }> {
  const file = join(mockupsDir(root), id, "verify", "report.json");
  let report: VerifyReport;
  try {
    report = JSON.parse(await readFile(file, "utf8")) as VerifyReport;
  } catch {
    throw new MockupError("not_found", "Noch kein Prüfbericht — zuerst `hubctl mockup verify` laufen lassen");
  }
  const parsed = parseReviewFindings(answer);
  if (!parsed.unreadable) {
    const count = (t: Finding["tier"]): number => parsed.findings.filter((f) => f.tier === t).length;
    const base = report.floorBase ?? report.floorFindings;
    report.floorBase = base;
    report.review = { at: now.toISOString(), floor: count("floor"), reflex: count("reflex"), finish: count("finish"), rejected: parsed.rejected, findings: parsed.findings };
    report.floorFindings = base + report.review.floor;
    const tmp = join(mockupsDir(root), id, "verify", `.report.${process.pid}.tmp`);
    await writeFile(tmp, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    await rename(tmp, file);
  }
  return { report, rejected: parsed.rejected, unreadable: parsed.unreadable };
}

/** Auftragstext für die frische Durchsicht eines gespeicherten Satzes. */
export async function reviewBriefFor(root: string, id: string): Promise<string> {
  const detail = await readMockup(root, id);
  if (!detail.plan) throw new MockupError("invalid", `Plan ungültig: ${detail.summary.problems.join("; ") || "unbekannt"}`);
  const screens: { key: string; html: string }[] = [];
  for (const s of detail.plan.screens) {
    for (const f of s.files) {
      try {
        screens.push({ key: `${s.id}/${f.fidelity}/${f.variant}`, html: await readFile(join(mockupsDir(root), id, f.path), "utf8") });
      } catch {
        /* fehlende Datei meldet verify als Floor-Befund */
      }
    }
  }
  return buildReviewBrief({ plan: detail.plan, screens });
}
