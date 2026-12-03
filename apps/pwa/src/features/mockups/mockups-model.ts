import { t } from "../../shared/i18n/index.ts";
import type { Breakpoint, DesignPlan, MockupFidelity, MockupScreen, ScreenFile } from "@ancientvoid/contracts";

/** Quelle der Entwürfe: ein Projektpfad oder `session:<id>` — der Worktree einer Session, in dem ein
 * Entwurf entsteht, bevor er committet ist (die API liest beides, ADR-0144). */
export const SESSION_TARGET_PREFIX = "session:";

export function mockupTarget(key: string): string {
  return key.startsWith(SESSION_TARGET_PREFIX)
    ? `session=${encodeURIComponent(key.slice(SESSION_TARGET_PREFIX.length))}`
    : `project=${encodeURIComponent(key)}`;
}

/** Beschriftung eines Stands: Haupt-Checkout mit allen Entwürfen, sonst Session-Titel oder Branch mit den neuen/geänderten. */
export function worktreeLabel(w: { path: string; branch: string | null; main: boolean; sets: number; changed: number; session: { title: string | null } | null }): string {
  const name = w.main
    ? t("mockups.stand_main", { branch: w.branch ?? "—" })
    : (w.session?.title ?? w.branch ?? w.path.split("/").filter(Boolean).pop() ?? w.path);
  return `${name} · ${w.main ? t("mockups.stand_sets", { count: w.sets }) : t("mockups.stand_changed", { count: w.changed })}`;
}

/** `#/entwuerfe?session=<id>` wählt die Session direkt (Link aus der Übergabe des Skills). */
export function targetFromHash(hash: string): string | null {
  const id = new URLSearchParams(hash.split("?")[1] ?? "").get("session");
  return id ? `${SESSION_TARGET_PREFIX}${id}` : null;
}

/**
 * EPIC-P99 (ADR-0144): reine Logik der Entwürfe-Seite — Geräte, Einpassen, Dateiwahl.
 * Kernregel (AC-P99-2): das Iframe bekommt die **echte** CSS-Breite des Geräts; nur die Anzeige
 * wird skaliert, damit Medienabfragen des Entwurfs die Gerätebreite auswerten.
 */
export const WIDTH_MIN = 280;
export const WIDTH_MAX = 1920;
export const CUSTOM_DEVICE = "custom";

export interface DeviceSize {
  name: string;
  width: number;
  height: number;
}

export const clampWidth = (n: number): number => (Number.isFinite(n) ? Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, Math.round(n))) : WIDTH_MIN);

/** Gerät in Hoch- oder Querformat; „Quer“ tauscht Breite und Höhe. */
export function oriented(bp: Pick<Breakpoint, "name" | "width" | "height">, landscape: boolean): DeviceSize {
  const [w, h] = landscape ? [Math.max(bp.width, bp.height), Math.min(bp.width, bp.height)] : [Math.min(bp.width, bp.height), Math.max(bp.width, bp.height)];
  return { name: bp.name, width: w, height: h };
}

/** Anzeigemaßstab: nie vergrößern, nie unter 10 %; ohne Platzangabe 1. */
export function fitScale(deviceWidth: number, available: number): number {
  if (!(available > 0) || !(deviceWidth > 0)) return 1;
  return Math.max(0.1, Math.min(1, available / deviceWidth));
}

export function variantsOf(screen: MockupScreen): string[] {
  return [...new Set(screen.files.map((f) => f.variant))].sort();
}

/** Datei für Variante und Fassung; fehlt die Fassung, die andere (lo vor hi) — nie nichts, solange es eine Datei gibt. */
export function screenFile(screen: MockupScreen, variant: string, fidelity: MockupFidelity): ScreenFile | null {
  const own = screen.files.filter((f) => f.variant === variant);
  return own.find((f) => f.fidelity === fidelity) ?? own.find((f) => f.fidelity === "lo") ?? own[0] ?? null;
}

export function fidelitiesOf(screen: MockupScreen, variant: string): MockupFidelity[] {
  return [...new Set(screen.files.filter((f) => f.variant === variant).map((f) => f.fidelity))].sort();
}

/** Gewählte Variante: Entscheidung vor Vorgabe „a“ vor erster vorhandener. */
export function defaultVariant(plan: DesignPlan, screen: MockupScreen): string {
  const decided = plan.decision?.variants[screen.id];
  const all = variantsOf(screen);
  if (decided && all.includes(decided)) return decided;
  return all.includes("a") ? "a" : (all[0] ?? "a");
}

/** Pfad der Datei relativ zu `docs/mockups/<id>/`, wie ihn die Render-Route erwartet. */
export const renderPath = (file: ScreenFile): string => file.path;

export type MockupMode = "frame" | "multi" | "compare" | "real";
export type MockupScheme = "auto" | "light" | "dark";
export const FONT_FACTORS = [100, 125, 150] as const;

/**
 * Gemeinsamer Maßstab für mehrere Geräte nebeneinander: alle Geräte teilen einen Faktor, damit die
 * Größenverhältnisse stimmen (Handy neben PC bleibt klein neben groß).
 */
export function fitRow(widths: readonly number[], available: number, gap = 12): number {
  const total = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, widths.length - 1);
  if (!(available > 0) || !(total > 0)) return 1;
  return Math.max(0.1, Math.min(1, (available - gap * Math.max(0, widths.length - 1)) / widths.reduce((a, b) => a + b, 0)));
}

/** Drei Geräte für „Nebeneinander“: Handy, Tablet, PC — nach Name, sonst kleinstes/mittleres/größtes. */
export function multiDevices(breakpoints: readonly Pick<Breakpoint, "name" | "width" | "height">[]): DeviceSize[] {
  if (breakpoints.length === 0) return [];
  const named = ["phone", "tablet", "desktop"].map((n) => breakpoints.find((b) => b.name === n)).filter((b): b is (typeof breakpoints)[number] => b !== undefined);
  if (named.length === 3) return named.map((b) => oriented(b, false)).map((d, i) => (i === 2 ? oriented(named[2]!, true) : d));
  const sorted = [...breakpoints].sort((a, b) => a.width - b.width);
  const pick = [sorted[0]!, sorted[Math.floor((sorted.length - 1) / 2)]!, sorted[sorted.length - 1]!];
  return [...new Map(pick.map((b) => [b.name, b])).values()].map((b) => oriented(b, b.width > b.height));
}

/** Breitenschwellen, die der Entwurf in seinen Medienabfragen selbst nennt (aufsteigend, ohne Doppelte). */
export function mediaBreakpoints(html: string): number[] {
  const found = new Set<number>();
  for (const m of html.matchAll(/\(\s*(?:min|max)-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)/gi)) found.add(Math.round(Number(m[1])));
  return [...found].sort((a, b) => a - b);
}

/** Schwellen, die bei gegebener Breite gelten (min-width ≤ Breite, max-width ≥ Breite) — als Kurzliste für die Anzeige. */
export function activeBreakpoints(html: string, width: number): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/\(\s*(min|max)-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)/gi)) {
    const kind = m[1]!.toLowerCase();
    const px = Math.round(Number(m[2]));
    const on = kind === "min" ? width >= px : width <= px;
    const label = `${kind}-width ${px}`;
    if (on && !out.includes(label)) out.push(label);
  }
  return out;
}

/**
 * Hell/Dunkel erzwingen: `prefers-color-scheme` im Iframe folgt dem System, nicht der Seite. Wir schreiben die
 * Abfragen des Entwurfs um (dunkel gewählt → „dark“ gilt immer, „light“ nie) und setzen `color-scheme`.
 */
export function applyScheme(html: string, scheme: MockupScheme): string {
  if (scheme === "auto") return html;
  const always = "(min-width: 0px)";
  const never = "(max-width: -1px)";
  const out = html.replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi, (_m, which: string) => (which.toLowerCase() === scheme ? always : never));
  return injectHead(out, `<meta name="color-scheme" content="${scheme}"><style>:root{color-scheme:${scheme}}</style>`);
}

/** Schriftfaktor des Geräts: Basisgröße der Seite in Prozent (wirkt auf rem-Größen). */
export function applyFontFactor(html: string, percent: number): string {
  if (percent === 100) return html;
  return injectHead(html, `<style>html{font-size:${Math.round(percent)}%}</style>`);
}

function injectHead(html: string, fragment: string): string {
  // Hinter die vom Hub vorangestellte CSP-Meta setzen, damit diese die erste Anweisung bleibt.
  const csp = /<meta[^>]*Content-Security-Policy[^>]*>/i.exec(html);
  if (csp) return html.slice(0, csp.index + csp[0].length) + fragment + html.slice(csp.index + csp[0].length);
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => `${h}${fragment}`) : `${fragment}${html}`;
}

/** Anmerkung zu einem Screen in einer Breite — flüchtig im Tab, Versand nur nach Vorschau (wie der Feedback-Korb). */
export interface MockupNote {
  screenId: string;
  screenTitle: string;
  variant: string;
  width: number;
  text: string;
}
export const NOTE_MAX = 600;
export const NOTES_MAX = 30;

export function addNote(notes: readonly MockupNote[], note: MockupNote): MockupNote[] {
  const text = note.text.trim().slice(0, NOTE_MAX);
  if (!text) return [...notes];
  return [...notes, { ...note, text }].slice(-NOTES_MAX);
}

/** Der Text, der an den Agenten geht — die Vorschau zeigt genau diese Zeichenkette. */
export function notesPrompt(setId: string, title: string, notes: readonly MockupNote[]): string {
  const lines = notes.map((n, i) => `${i + 1}. ${n.screenTitle} (Screen ${n.screenId}, Variante ${n.variant.toUpperCase()}, ${n.width} px): ${n.text}`);
  return [`Anmerkungen zum Entwurf „${title}“ (docs/mockups/${setId}/):`, ...lines, "", "Bitte die Screens entsprechend überarbeiten und danach `hubctl mockup verify` fahren."].join("\n");
}

/** Prototyp (T99.9a): Ziel-Screen für einen Auslöser im aktuellen Screen; null = kein Übergang (nie raten). */
export function nextScreen(plan: Pick<DesignPlan, "flow" | "screens">, from: string, trigger: unknown): string | null {
  if (typeof trigger !== "string" || trigger.length === 0 || trigger.length > 100) return null;
  const edge = plan.flow.find((e) => e.from === from && e.trigger === trigger);
  return edge && plan.screens.some((s) => s.id === edge.to) ? edge.to : null;
}

/** Nachricht eines Entwurfs (wire.js) → Auslöser; alles andere wird verworfen. */
export function flowTrigger(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  const d = data as { mockup?: unknown; trigger?: unknown };
  return d.mockup === "flow" && typeof d.trigger === "string" ? d.trigger : null;
}

// --- Prüfstatus (T99.14) ---

type CheckTier = "floor" | "reflex" | "finish";

export interface CheckFinding {
  rule: string;
  tier: CheckTier;
  title: string;
  message: string;
  at?: string;
  /** `<screen>/<fidelity>/<variant>` */
  screen?: string;
  overridden?: boolean;
}

export interface CheckReport {
  generatedAt: string;
  floor: number;
  reflex: number;
  finish: number;
  /** Render verlangt, aber nicht gelaufen → sichtbarer Hinweis statt Grün. */
  renderMissing: string | null;
  renderRan: boolean;
  review: { floor: number; reflex: number; finish: number } | null;
  findings: CheckFinding[];
}

const isTier = (v: unknown): v is CheckTier => v === "floor" || v === "reflex" || v === "finish";
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** Liest `verify/report.json` defensiv; Unlesbares ergibt `null` (= ungeprüft), nie ein falsches Grün. */
export function readCheckReport(raw: unknown): CheckReport | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || typeof r["generatedAt"] !== "string" || !Array.isArray(r["screens"])) return null;
  const findings: CheckFinding[] = [];
  for (const sc of r["screens"] as Record<string, unknown>[]) {
    for (const f of Array.isArray(sc?.["findings"]) ? (sc["findings"] as Record<string, unknown>[]) : []) {
      if (!isTier(f["tier"]) || typeof f["rule"] !== "string" || typeof f["message"] !== "string") continue;
      const item: CheckFinding = { rule: f["rule"], tier: f["tier"], title: typeof f["title"] === "string" ? f["title"] : f["rule"], message: f["message"], screen: typeof f["screen"] === "string" ? f["screen"] : String(sc["key"] ?? "") };
      if (typeof f["at"] === "string") item.at = f["at"];
      if (f["overridden"]) item.overridden = true;
      findings.push(item);
    }
  }
  const rev = r["review"] as Record<string, unknown> | undefined;
  const reviewFindings = Array.isArray(rev?.["findings"]) ? (rev["findings"] as Record<string, unknown>[]) : [];
  for (const f of reviewFindings) {
    if (isTier(f["tier"]) && typeof f["rule"] === "string" && typeof f["message"] === "string") findings.push({ rule: f["rule"], tier: f["tier"], title: typeof f["title"] === "string" ? f["title"] : f["rule"], message: f["message"], ...(typeof f["screen"] === "string" ? { screen: f["screen"] } : {}), ...(typeof f["at"] === "string" ? { at: f["at"] } : {}) });
  }
  const render = r["render"] as Record<string, unknown> | undefined;
  const missing = render?.["requested"] === true && render["ran"] !== true;
  const open = (t: CheckTier): number => findings.filter((f) => f.tier === t && !f.overridden).length;
  return {
    generatedAt: r["generatedAt"],
    floor: Math.max(num(r["floorFindings"]), open("floor")),
    reflex: open("reflex"),
    finish: open("finish"),
    renderMissing: missing ? (typeof render?.["reason"] === "string" ? render["reason"] : "unbekannt") : null,
    renderRan: render?.["ran"] === true,
    review: rev ? { floor: num(rev["floor"]), reflex: num(rev["reflex"]), finish: num(rev["finish"]) } : null,
    findings,
  };
}

/** Ordnet einen Fundstellen-Schlüssel (`screen/fidelity/variant`) den Reglern der Seite zu. */
export function parseFindingKey(key: string | undefined): { screen: string; fidelity: MockupFidelity; variant: string } | null {
  const m = /^([a-z0-9-]+)\/(lo|hi)\/([a-z0-9-]+)$/.exec(key ?? "");
  return m ? { screen: m[1]!, fidelity: m[2] as MockupFidelity, variant: m[3]! } : null;
}

/** Offene Befunde eines Screens (alle Varianten), Floor zuerst. */
export function findingsOfScreen(report: CheckReport, screenId: string): CheckFinding[] {
  const order: Record<CheckTier, number> = { floor: 0, reflex: 1, finish: 2 };
  return report.findings.filter((f) => !f.overridden && (f.screen ?? "").split("/")[0] === screenId).sort((a, b) => order[a.tier] - order[b.tier]);
}
