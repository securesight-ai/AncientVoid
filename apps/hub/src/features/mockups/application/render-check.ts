import type { Finding } from "../domain/gates/index.ts";

/** Prüfbreiten (CSS-Pixel): kleines und großes Handy, Tablet, kleiner und großer Desktop. */
const RENDER_WIDTHS: readonly number[] = [360, 390, 820, 1180, 1440];
/** Tippflächen werden nur dort geprüft, wo ein Daumen bedient. */
const TOUCH_MAX_WIDTH = 820;
const PAGE_TIMEOUT_MS = 8000;

export interface RenderItem {
  /** Schlüssel für Befunde, z. B. `start/lo/a`. */
  key: string;
  /** Selbstständiges HTML (bereits eingebettet, siehe `renderMockupHtml`). */
  html: string;
}

export interface RenderCheckResult {
  ran: boolean;
  /** Grund, wenn nicht gelaufen — wird dem Menschen gezeigt, nie als Grün gewertet. */
  reason?: string;
  widths: number[];
  durationMs: number;
  findings: Finding[];
}

interface PageLike {
  setViewportSize(s: { width: number; height: number }): Promise<void>;
  setContent(html: string, o?: { waitUntil?: string; timeout?: number }): Promise<void>;
  evaluate<T>(script: string): Promise<T>;
  on(event: string, cb: (arg: { type(): string; text(): string } | Error) => void): void;
  close(): Promise<void>;
}
interface BrowserLike {
  newPage(): Promise<PageLike>;
  close(): Promise<void>;
}
export interface BrowserLauncher {
  launch(): Promise<BrowserLike>;
}

/** Läuft im Browser: misst Überlauf, zu breite, zu kleine und überdeckte bedienbare Elemente. */
const MEASURE = `(() => {
  const vw = document.documentElement.clientWidth;
  const sel = 'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[onclick]';
  const d = (el) => (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ((el.textContent || el.getAttribute('aria-label') || '').trim() ? ' „' + (el.textContent || el.getAttribute('aria-label')).trim().replace(/\\s+/g, ' ').slice(0, 30) + '“' : '')).slice(0, 80);
  const out = { overflow: document.documentElement.scrollWidth - vw, wide: [], small: [], overlaps: [] };
  for (const el of document.querySelectorAll(sel)) {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1 || r.left < -1) out.wide.push(d(el));
    if (r.width < 44 || r.height < 44) out.small.push(d(el) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
    const x = Math.min(Math.max(r.left + r.width / 2, 0), vw - 1), y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    if (top && top !== el && !el.contains(top) && !top.contains(el)) out.overlaps.push(d(el) + ' ← ' + d(top));
  }
  window.scrollTo(0, 0);
  return out;
})()`;

interface Measure { overflow: number; wide: string[]; small: string[]; overlaps: string[] }

async function defaultLauncher(): Promise<BrowserLauncher> {
  // Literales import(): Playwright ist Entwicklungsabhängigkeit, kein Laufzeit-Muss (import-nur-literal).
  const mod = (await import("playwright")) as { chromium?: BrowserLauncher };
  if (!mod.chromium) throw new Error("playwright ohne chromium");
  return mod.chromium;
}

const notRun = (reason: string, widths: number[], started: number): RenderCheckResult => ({ ran: false, reason, widths, durationMs: Date.now() - started, findings: [] });

export async function renderCheck(items: readonly RenderItem[], opts: { widths?: readonly number[]; launcher?: BrowserLauncher } = {}): Promise<RenderCheckResult> {
  const started = Date.now();
  const widths = [...(opts.widths ?? RENDER_WIDTHS)];
  let browser: BrowserLike;
  try {
    browser = await (opts.launcher ?? (await defaultLauncher())).launch();
  } catch (e) {
    return notRun(`Browser nicht startbar: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`, widths, started);
  }
  // Schlüssel → Befund → Breiten, damit ein Mangel einmal mit allen betroffenen Breiten erscheint.
  const agg = new Map<string, { f: Finding; widths: number[] }>();
  const add = (key: string, w: number, f: Omit<Finding, "screen">): void => {
    const id = `${key}|${f.rule}|${f.at ?? ""}|${f.message}`;
    const cur = agg.get(id);
    if (cur) cur.widths.push(w);
    else agg.set(id, { f: { ...f, screen: key }, widths: [w] });
  };
  try {
    for (const item of items) {
      for (const w of widths) {
        const page = await browser.newPage();
        const errors: string[] = [];
        page.on("console", (m) => {
          // frame-ancestors per meta ist unwirksam, aber Teil unserer eigenen Schutzhülle — kein Mangel des Entwurfs.
          if (!(m instanceof Error) && m.type() === "error" && !/'frame-ancestors' is ignored/.test(m.text())) errors.push(m.text());
        });
        page.on("pageerror", (e) => {
          if (e instanceof Error) errors.push(e.message);
        });
        try {
          await page.setViewportSize({ width: w, height: 900 });
          await page.setContent(item.html, { waitUntil: "load", timeout: PAGE_TIMEOUT_MS });
          const m = await page.evaluate<Measure>(MEASURE);
          if (m.overflow > 1) add(item.key, w, { rule: "render.overflow", tier: "floor", title: "Waagerechter Überlauf", message: "Seite scrollt waagerecht (breiter als der Anzeigebereich)." });
          for (const x of m.wide) add(item.key, w, { rule: "render.wide", tier: "floor", title: "Element ragt aus dem Bild", message: "Bedienelement außerhalb des Anzeigebereichs.", at: x });
          if (w <= TOUCH_MAX_WIDTH) for (const x of m.small) add(item.key, w, { rule: "render.tap-size", tier: "floor", title: "Tippfläche unter 44 px", message: "Gemessene Fläche kleiner als 44×44.", at: x });
          for (const x of m.overlaps) add(item.key, w, { rule: "render.overlap", tier: "reflex", title: "Bedienelement überdeckt", message: "Mittelpunkt wird von einem anderen Element verdeckt.", at: x });
          for (const e of errors) add(item.key, w, { rule: "render.console", tier: "reflex", title: "Konsolenfehler", message: e.slice(0, 200) });
        } catch (e) {
          add(item.key, w, { rule: "render.failed", tier: "floor", title: "Rendern fehlgeschlagen", message: e instanceof Error ? e.message.split("\n")[0]!.slice(0, 200) : "unbekannt" });
        } finally {
          await page.close().catch(() => undefined);
        }
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
  }
  const findings = [...agg.values()].map(({ f, widths: ws }) => ({ ...f, message: `${f.message} (bei ${ws.join(", ")} px)` }));
  return { ran: true, widths, durationMs: Date.now() - started, findings };
}
