import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "playwright";
import { BrowserError } from "../domain/errors.ts";
import {
  BROWSER_ARTIFACT_MAX_BYTES,
  BROWSER_FRAME_MIN_INTERVAL_MS,
  BROWSER_FRAME_QUALITY,
  BROWSER_MAX_ARTIFACTS_PER_SESSION,
  BROWSER_TEST_TOTAL_TIMEOUT_MS,
  BROWSER_VIEWPORTS,
} from "@ancientvoid/contracts";
import type {
  BrowserAction,
  BrowserLogEntry,
  BrowserPick,
  BrowserStatus,
  BrowserTestCase,
  BrowserTestRun,
  BrowserTestStep,
} from "@ancientvoid/contracts";
import { resolveTarget } from "../domain/target-guard.ts";
import { PICK_ARGS, pickInPage, type PickRaw } from "./pick-script.ts";
import type { BrowserServiceOptions, Live } from "./browser-models.ts";
import { clip, now } from "./browser-models.ts";
import { BrowserRuntime } from "./browser-runtime.ts";

export type { BrowserServiceOptions } from "./browser-models.ts";
export { chromiumLaunchOptions } from "./browser-models.ts";

/**
 * EPIC-P39 (ADR-0059): Browser-Dienst. Öffentliche Session-Operationen und Testläufe.
 * Prozess/Context-Guard: BrowserRuntime. Fällt der Browser aus, bleibt der Hub unberührt (K7).
 */
export class BrowserService extends BrowserRuntime {
  constructor(opts: BrowserServiceOptions) {
    super(opts);
  }

  // ---- Öffentliche Operationen --------------------------------------------------------------------------------
  async status(sessionId: string): Promise<BrowserStatus> {
    const l = this.live.get(sessionId);
    const allowed = await this.refreshAllowed(sessionId, l);
    const base = {
      sessionId,
      allowedOrigins: [...allowed],
      testRunning: this.runningFor(sessionId),
    };
    if (!l) {
      return { ...base, state: this.unavailable ? "unavailable" : "closed", unavailableReason: this.unavailable, url: null, title: null, viewport: "desktop", headless: this.headless, canBack: false, canForward: false, log: [], openedAt: null };
    }
    // Navigation API (Chromium): ehrlicher Zustand statt immer aktiver Knöpfe.
    const nav = await l.page.evaluate(() => {
      const n = (window as unknown as { navigation?: { canGoBack: boolean; canGoForward: boolean } }).navigation;
      return { back: n?.canGoBack ?? false, forward: n?.canGoForward ?? false };
    }).catch(() => ({ back: false, forward: false }));
    return {
      ...base,
      state: "open",
      headless: this.headless,
      unavailableReason: null,
      url: l.page.url() === "about:blank" ? null : l.page.url(),
      title: await l.page.title().catch(() => null),
      viewport: l.viewport,
      canBack: nav.back,
      canForward: nav.forward,
      log: [...l.log],
      openedAt: l.openedAt,
    };
  }

  async open(sessionId: string, url?: string): Promise<BrowserStatus> {
    return this.locked(sessionId, async () => {
      let l = this.live.get(sessionId);
      if (!l) {
        if (this.contextCount() >= this.maxContexts) throw new BrowserError("quota", `Höchstens ${this.maxContexts} Browser-Kontexte gleichzeitig — bitte einen anderen schließen.`);
        const allowedRef = { set: await this.refreshAllowed(sessionId) };
        const log: BrowserLogEntry[] = [];
        const context = await this.newGuardedContext(allowedRef, log, "desktop");
        const page = await context.newPage();
        context.on("page", (p) => {
          if (p !== page) {
            log.push({ at: now(), kind: "blocked", level: "warning", text: "Neues Fenster wurde geschlossen (nur ein Tab je Kontext)." });
            void p.close().catch(() => undefined);
          }
        });
        l = { context, page, viewport: "desktop", allowed: allowedRef.set, log, openedAt: now(), lastUsed: Date.now(), lastFrame: null, seq: 0 };
        this.live.set(sessionId, l);
        this.startReaper();
      }
      l.lastUsed = Date.now();
      if (url) await this.navigate(sessionId, l, url);
      return this.status(sessionId);
    });
  }

  private async navigate(sessionId: string, l: Live, input: string): Promise<void> {
    await this.refreshAllowed(sessionId, l);
    const verdict = resolveTarget(input, l.allowed);
    if (!verdict.ok) throw new BrowserError("blocked", verdict.reason);
    try {
      await l.page.goto(verdict.url, { timeout: 15_000, waitUntil: "domcontentloaded" });
    } catch (err) {
      throw new BrowserError("failed", `Seite nicht erreichbar: ${clip(err instanceof Error ? err.message.split("\n")[0]! : String(err), 200)}`);
    }
  }

  async act(sessionId: string, action: BrowserAction): Promise<BrowserStatus> {
    return this.locked(sessionId, async () => {
      const l = this.live.get(sessionId);
      if (!l) throw new BrowserError("closed", "Der Browser ist nicht geöffnet.");
      l.lastUsed = Date.now();
      l.lastFrame = null;
      const page = l.page;
      switch (action.type) {
        case "navigate": await this.navigate(sessionId, l, action.url); break;
        case "reload": await page.reload({ timeout: 15_000, waitUntil: "domcontentloaded" }).catch(() => undefined); break;
        case "back": await page.goBack({ timeout: 15_000, waitUntil: "domcontentloaded" }).catch(() => undefined); break;
        case "forward": await page.goForward({ timeout: 15_000, waitUntil: "domcontentloaded" }).catch(() => undefined); break;
        case "click": await page.mouse.click(action.x, action.y); break;
        case "type": await page.keyboard.type(action.text); break;
        case "press": await page.keyboard.press(action.key); break;
        case "scroll": await page.mouse.wheel(0, action.dy); break;
        case "viewport":
          l.viewport = action.preset;
          await page.setViewportSize(BROWSER_VIEWPORTS[action.preset]);
          break;
      }
      return this.status(sessionId);
    });
  }

  /** Letztes Bild (begrenzt in Rate und Größe); `null`, wenn der Browser nicht offen ist. */
  async frame(sessionId: string): Promise<{ data: Buffer; seq: number } | null> {
    const l = this.live.get(sessionId);
    if (!l) return null;
    l.lastUsed = Date.now();
    if (l.lastFrame && Date.now() - l.lastFrame.at < BROWSER_FRAME_MIN_INTERVAL_MS) return l.lastFrame;
    const data = await l.page.screenshot({ type: "jpeg", quality: BROWSER_FRAME_QUALITY, animations: "disabled", timeout: 5_000 }).catch(() => null);
    if (!data) return l.lastFrame;
    l.lastFrame = { at: Date.now(), seq: ++l.seq, data };
    return l.lastFrame;
  }

  async screenshot(sessionId: string, area?: { x: number; y: number; width: number; height: number }): Promise<Buffer | null> {
    const l = this.live.get(sessionId);
    if (!l) return null;
    const shot = await l.page.screenshot({ type: "png", animations: "disabled", timeout: 8_000, ...(area && area.width > 0 && area.height > 0 ? { clip: area } : {}) }).catch(() => null);
    return shot && shot.length <= BROWSER_ARTIFACT_MAX_BYTES * 4 ? shot : null;
  }

  async pick(sessionId: string, x: number, y: number): Promise<BrowserPick> {
    const l = this.live.get(sessionId);
    if (!l) throw new BrowserError("closed", "Der Browser ist nicht geöffnet.");
    l.lastUsed = Date.now();
    const raw = (await l.page.evaluate(pickInPage, PICK_ARGS(x, y)).catch(() => null)) as PickRaw;
    if (!raw) throw new BrowserError("not_found", "An dieser Stelle gibt es kein Element.");
    return { ...raw, source: null, url: l.page.url() };
  }

  async close(sessionId: string): Promise<void> {
    const l = this.live.get(sessionId);
    this.live.delete(sessionId);
    for (const [key, t] of this.tests) if (key.startsWith(`${sessionId}:`)) t.controller.abort();
    if (l) await l.context.close().catch(() => undefined);
    await this.maybeCloseBrowser();
  }

  async closeAll(): Promise<void> {
    for (const id of [...this.live.keys()]) await this.close(id);
    for (const t of this.tests.values()) t.controller.abort();
    await this.maybeCloseBrowser();
  }

  // ---- Testläufe (T39.4) ----------------------------------------------------------------------------------------
  private journal(run: BrowserTestRun): void {
    appendFileSync(join(this.sessionDir(run.sessionId), "tests.jsonl"), `${JSON.stringify(run)}\n`);
  }

  /** Gefaltet aus dem Journal; ein `running`-Lauf ohne lebenden Prozess ist `unknown` (K7: nie erfundener Erfolg). */
  listTests(sessionId: string): BrowserTestRun[] {
    const file = join(this.dataDir, sessionId.replace(/[^\w-]/g, "_"), "tests.jsonl");
    if (!existsSync(file)) return [];
    const byId = new Map<string, BrowserTestRun>();
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const run = JSON.parse(line) as BrowserTestRun;
        byId.set(run.id, run);
      } catch {
        // beschädigte Zeile: übersprungen, Rest bleibt lesbar
      }
    }
    return [...byId.values()]
      .map((r) => (r.state === "running" && !this.tests.has(`${sessionId}:${r.id}`) ? { ...r, state: "unknown" as const, note: "Der Hub wurde während des Laufs beendet — Ergebnis unbekannt, nichts wird wiederholt." } : r))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 50);
  }

  /** Pfad für eingefrorene Tests (Regel 6); Routen nutzen artifactBytes. */
  artifactPath(sessionId: string, runId: string): string | null {
    const file = join(this.dataDir, sessionId.replace(/[^\w-]/g, "_"), "artifacts", `${runId.replace(/[^\w-]/g, "_")}.png`);
    return existsSync(file) ? file : null;
  }

  artifactBytes(sessionId: string, runId: string): Buffer | null {
    const file = this.artifactPath(sessionId, runId);
    return file ? readFileSync(file) : null;
  }

  private pruneArtifacts(sessionId: string): void {
    const dir = join(this.sessionDir(sessionId), "artifacts");
    const files = readdirSync(dir).map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const old of files.slice(BROWSER_MAX_ARTIFACTS_PER_SESSION)) unlinkSync(join(dir, old.f));
  }

  /** Startet den Lauf und gibt sofort den `running`-Eintrag zurück; der Abschluss läuft im Hintergrund. */
  async runTest(sessionId: string, test: BrowserTestCase): Promise<BrowserTestRun> {
    if (this.runningFor(sessionId)) throw new BrowserError("busy", "In dieser Session läuft schon ein Testlauf.");
    if (this.contextCount() >= this.maxContexts) throw new BrowserError("quota", `Höchstens ${this.maxContexts} Browser-Kontexte gleichzeitig.`);
    const allowedRef = { set: await this.refreshAllowed(sessionId) };
    const log: BrowserLogEntry[] = [];
    // Eigener Context: der manuelle Browser und der Test schreiben nie in dieselben Cookies/Seiten.
    const context = await this.newGuardedContext(allowedRef, log, test.viewport);
    const runId = randomUUID();
    const key = `${sessionId}:${runId}`;
    const controller = new AbortController();
    this.tests.set(key, { runId: key, controller, context });
    this.startReaper();
    const run: BrowserTestRun = { id: runId, sessionId, name: test.name, state: "running", viewport: test.viewport, startedAt: now(), finishedAt: null, steps: [], log: [], artifact: null, note: null };
    this.journal(run);
    void this.execute(sessionId, run, test, context, allowedRef.set, log, controller).finally(async () => {
      this.tests.delete(key);
      await context.close().catch(() => undefined);
      await this.maybeCloseBrowser();
    });
    return run;
  }

  abortTest(sessionId: string, runId: string): boolean {
    const t = this.tests.get(`${sessionId}:${runId}`);
    if (!t) return false;
    t.controller.abort();
    return true;
  }

  private async execute(sessionId: string, run: BrowserTestRun, test: BrowserTestCase, context: BrowserContext, allowed: Set<string>, log: BrowserLogEntry[], controller: AbortController): Promise<void> {
    const deadline = setTimeout(() => controller.abort("timeout"), BROWSER_TEST_TOTAL_TIMEOUT_MS);
    const finish = async (state: BrowserTestRun["state"], note: string | null, page?: Page) => {
      let artifact: BrowserTestRun["artifact"] = null;
      if (page) {
        const shot = await page.screenshot({ type: "png", timeout: 5_000 }).catch(() => null);
        if (shot && shot.length <= BROWSER_ARTIFACT_MAX_BYTES) {
          const name = `${run.id}.png`;
          writeFileSync(join(this.sessionDir(sessionId), "artifacts", name), shot);
          artifact = { name, bytes: shot.length };
          this.pruneArtifacts(sessionId);
        }
      }
      this.journal({ ...run, state, finishedAt: now(), log: log.slice(-30), artifact, note });
    };
    let page: Page | undefined;
    try {
      page = await context.newPage();
      for (let i = 0; i < test.steps.length; i++) {
        if (controller.signal.aborted) {
          await finish(controller.signal.reason === "timeout" ? "failed" : "aborted", controller.signal.reason === "timeout" ? "Gesamtzeit überschritten" : "Abgebrochen", page);
          return;
        }
        const step = test.steps[i]!;
        const res = await this.runStep(page, step, allowed);
        run.steps.push({ index: i, type: step.type, ok: res === null, detail: res });
        if (res !== null) {
          await finish("failed", null, page);
          return;
        }
      }
      await finish("passed", null, page);
    } catch (err) {
      await finish("failed", clip(err instanceof Error ? err.message : String(err), 300), page).catch(() => undefined);
    } finally {
      clearTimeout(deadline);
    }
  }

  /** `null` = Schritt erfüllt, sonst die Fehlerbeschreibung. */
  private async runStep(page: Page, step: BrowserTestStep, allowed: Set<string>): Promise<string | null> {
    const timeout = step.timeoutMs;
    try {
      switch (step.type) {
        case "goto": {
          const verdict = resolveTarget(step.url, allowed);
          if (!verdict.ok) return verdict.reason;
          await page.goto(verdict.url, { timeout, waitUntil: "domcontentloaded" });
          return null;
        }
        case "click": await page.locator(step.selector).first().click({ timeout }); return null;
        case "fill": await page.locator(step.selector).first().fill(step.value, { timeout }); return null;
        case "expectVisible": await page.locator(step.selector).first().waitFor({ state: "visible", timeout }); return null;
        case "expectText": {
          const found = await page.locator(step.selector).filter({ hasText: step.text }).first().waitFor({ state: "visible", timeout }).then(() => true, () => false);
          if (found) return null;
          const actual = await page.locator(step.selector).first().innerText({ timeout: 500 }).catch(() => null);
          return `Text „${step.text}“ nicht gefunden in ${step.selector}${actual !== null ? ` (aktuell: „${clip(actual.replace(/\s+/g, " "), 80)}“)` : " (Element fehlt)"}`;
        }
        case "expectUrl": {
          const start = Date.now();
          while (Date.now() - start < timeout) {
            if (page.url().includes(step.contains)) return null;
            await page.waitForTimeout(100);
          }
          return `URL enthält „${step.contains}“ nicht (aktuell: ${page.url()})`;
        }
      }
    } catch (err) {
      return clip(err instanceof Error ? err.message.split("\n")[0]! : String(err), 300);
    }
  }
}

export { BrowserError } from "../domain/errors.ts";
