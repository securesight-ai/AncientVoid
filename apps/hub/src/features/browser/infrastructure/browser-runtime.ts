import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Browser, BrowserContext } from "playwright";
import { BrowserError } from "../domain/errors.ts";
import {
  BROWSER_IDLE_CLOSE_MS,
  BROWSER_MAX_CONSOLE_ENTRIES,
  BROWSER_MAX_CONTEXTS,
  BROWSER_VIEWPORTS,
} from "@ancientvoid/contracts";
import type { BrowserLogEntry, BrowserViewportName } from "@ancientvoid/contracts";
import { allowedOriginSet, announcedActionPorts, checkUrl, checkWebSocketUrl, type ActionOutputView } from "../domain/target-guard.ts";
import type { ActiveTest, BrowserServiceOptions, Live } from "./browser-models.ts";
import { chromiumLaunchOptions, clip, now } from "./browser-models.ts";

/**
 * EPIC-P39 (ADR-0059): Browser-Prozess und Context-Guard.
 * Der Hub-Prozess besitzt EINEN Headless-Chromium und je Session einen isolierten Context
 * (inkognito: eigene Cookies/Storage). Öffentliche Operationen und Testläufe liegen in BrowserService.
 */
export abstract class BrowserRuntime {
  protected readonly dataDir: string;
  protected readonly extra: string[];
  protected readonly portsFor: (sessionId: string) => Promise<number[]>;
  protected readonly maxContexts: number;
  protected readonly launcher: () => Promise<Browser>;
  protected readonly isActive: (sessionId: string) => boolean;
  protected readonly headless: boolean;
  protected readonly hubPort: number;
  /** EPIC-P119 T119.6 (ADR-0156): die Befehle der Session — gesetzt von der Composition, sonst null. */
  protected actionRuns: ActionOutputView | null = null;
  protected browser: Browser | null = null;
  protected launching: Promise<Browser> | null = null;
  protected unavailable: string | null = null;
  protected readonly live = new Map<string, Live>();
  protected readonly tests = new Map<string, ActiveTest>();
  protected readonly locks = new Map<string, Promise<unknown>>();
  protected reaper: NodeJS.Timeout | null = null;
  protected readonly reapEveryMs = 15_000;

  constructor(opts: BrowserServiceOptions) {
    this.dataDir = join(opts.dataDir, "browser");
    this.extra = opts.extraOrigins ?? [];
    this.portsFor = opts.portsFor;
    this.maxContexts = opts.maxContexts ?? BROWSER_MAX_CONTEXTS;
    this.isActive = opts.isActive ?? (() => true);
    this.headless = opts.headless ?? true;
    this.hubPort = opts.hubPort ?? 0;
    this.launcher = opts.launcher ?? (() => this.launchChromium());
  }

  // ---- Browser-Prozess ---------------------------------------------------------------------------------------
  protected async launchChromium(): Promise<Browser> {
    const { chromium } = await import("playwright");
    return chromium.launch(chromiumLaunchOptions(this.headless));
  }

  protected async ensureBrowser(): Promise<Browser> {
    if (this.browser?.isConnected()) return this.browser;
    this.launching ??= this.launcher()
      .then((b) => {
        this.browser = b;
        this.unavailable = null;
        b.on("disconnected", () => {
          this.browser = null;
          for (const [id, l] of this.live) if (!l.context.browser()?.isConnected()) this.live.delete(id);
        });
        return b;
      })
      .catch((err) => {
        const hint = this.headless ? "" : " — der sichtbare Modus braucht eine Anzeige auf dem Host (browserHeadless: true schaltet zurück)";
        this.unavailable = clip(`${err instanceof Error ? err.message.split("\n")[0]! : String(err)}${hint}`, 300);
        throw new BrowserError("unavailable", `Browser nicht verfügbar: ${this.unavailable}`);
      })
      .finally(() => {
        this.launching = null;
      });
    return this.launching;
  }

  protected contextCount(): number {
    return this.live.size + this.tests.size;
  }

  protected async maybeCloseBrowser(): Promise<void> {
    if (this.contextCount() === 0 && this.browser) {
      const b = this.browser;
      this.browser = null;
      await b.close().catch(() => undefined);
    }
    if (this.contextCount() === 0 && this.reaper) {
      clearInterval(this.reaper);
      this.reaper = null;
    }
  }

  protected startReaper(): void {
    if (this.reaper) return;
    this.reaper = setInterval(() => {
      for (const [id, l] of this.live) if (!this.isActive(id) || Date.now() - l.lastUsed > BROWSER_IDLE_CLOSE_MS) void this.close(id);
    }, this.reapEveryMs);
    this.reaper.unref();
  }

  /** Pro Session serialisieren — manuelle Aktionen überlappen sich nie. */
  protected async locked<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(sessionId) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(fn);
    this.locks.set(sessionId, next);
    try {
      return await next;
    } finally {
      if (this.locks.get(sessionId) === next) this.locks.delete(sessionId);
    }
  }

  // ---- Context ------------------------------------------------------------------------------------------------------
  protected async newGuardedContext(allowedRef: { set: Set<string> }, log: BrowserLogEntry[], viewport: BrowserViewportName): Promise<BrowserContext> {
    const browser = await this.ensureBrowser();
    const context = await browser.newContext({
      viewport: BROWSER_VIEWPORTS[viewport],
      acceptDownloads: false,
      serviceWorkers: "block",
      permissions: [],
      javaScriptEnabled: true,
      ignoreHTTPSErrors: false,
    });
    const push = (entry: Omit<BrowserLogEntry, "at">) => {
      log.push({ at: now(), ...entry, text: clip(entry.text, 500) });
      if (log.length > BROWSER_MAX_CONSOLE_ENTRIES) log.splice(0, log.length - BROWSER_MAX_CONSOLE_ENTRIES);
    };
    // Jeder Request (auch jeder Redirect-Schritt) läuft durch die Zielprüfung.
    await context.route("**/*", async (route) => {
      const url = route.request().url();
      if (url.startsWith("data:") || url.startsWith("blob:") || url === "about:blank") return route.continue();
      const verdict = checkUrl(url, allowedRef.set);
      if (!verdict.ok) {
        push({ kind: "blocked", level: "error", text: `${url} — ${verdict.reason}` });
        return route.abort("blockedbyclient");
      }
      // Redirects nicht dem Browser überlassen (route.continue() folgt ihnen intern, ohne erneute Prüfung):
      // selbst holen, Location prüfen und die 3xx-Antwort ausliefern — der Browser stellt dann einen neuen,
      // wieder geprüften Request.
      try {
        const response = await route.fetch({ maxRedirects: 0, timeout: 30_000 });
        const status = response.status();
        const location = response.headers()["location"];
        if (status >= 300 && status < 400 && location) {
          const next = checkUrl(new URL(location, url).toString(), allowedRef.set);
          if (!next.ok) {
            push({ kind: "blocked", level: "error", text: `Redirect von ${url} nach ${location} — ${next.reason}` });
            return await route.abort("blockedbyclient");
          }
        }
        return await route.fulfill({ response });
      } catch (err) {
        push({ kind: "network", level: "error", text: `${url} — ${err instanceof Error ? err.message.split("\n")[0] : "Abruf fehlgeschlagen"}` });
        return route.abort("failed").catch(() => undefined);
      }
    });
    await context.routeWebSocket(/.*/, (ws) => {
      const verdict = checkWebSocketUrl(ws.url(), allowedRef.set);
      if (!verdict.ok) {
        push({ kind: "blocked", level: "error", text: `WebSocket ${ws.url()} — ${verdict.reason}` });
        void ws.close({ code: 1008, reason: "blocked" });
        return;
      }
      ws.connectToServer();
    });
    context.on("page", (p) => {
      p.on("console", (m) => {
        if (m.type() === "error" || m.type() === "warning") push({ kind: "console", level: m.type(), text: m.text() });
      });
      p.on("pageerror", (e) => push({ kind: "pageerror", level: "error", text: e.message }));
      p.on("requestfailed", (r) => {
        if (r.failure()?.errorText !== "net::ERR_BLOCKED_BY_CLIENT") push({ kind: "network", level: "error", text: `${r.method()} ${r.url()} — ${r.failure()?.errorText ?? "fehlgeschlagen"}` });
      });
      p.on("response", (r) => {
        if (r.status() >= 400) push({ kind: "network", level: "error", text: `${r.status()} ${r.url()}` });
      });
    });
    return context;
  }

  /** EPIC-P119 T119.6 (ADR-0156): der Dienst folgt den Befehlen der Session — die Ausgabe eines laufenden Befehls erweitert ihre erlaubten Ports. */
  followActions(runs: ActionOutputView): void {
    this.actionRuns = runs;
  }

  /** Ports, die laufende Befehle der Session nennen; ohne angebundenen Runner gelten sie als keine. */
  private announcedPortsFor(sessionId: string): number[] {
    if (!this.actionRuns) return [];
    return announcedActionPorts(this.actionRuns.list(sessionId), this.hubPort);
  }

  protected async refreshAllowed(sessionId: string, l?: Live): Promise<Set<string>> {
    const workspace = await this.portsFor(sessionId).catch(() => []);
    const set = allowedOriginSet([...workspace, ...this.announcedPortsFor(sessionId)], this.extra);
    if (l) {
      l.allowed.clear();
      for (const o of set) l.allowed.add(o);
    }
    return set;
  }

  protected runningFor(sessionId: string): boolean {
    return [...this.tests.keys()].some((k) => k.startsWith(`${sessionId}:`));
  }

  protected sessionDir(sessionId: string): string {
    const dir = join(this.dataDir, sessionId.replace(/[^\w-]/g, "_"));
    mkdirSync(join(dir, "artifacts"), { recursive: true });
    return dir;
  }

  /** Subklasse schließt den Session-Context (Reaper und closeAll). */
  abstract close(sessionId: string): Promise<void>;
}
