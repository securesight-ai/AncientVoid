import type { Browser, BrowserContext, Page } from "playwright";
import type { BrowserLogEntry, BrowserViewportName } from "@ancientvoid/contracts";

/**
 * EPIC-P39 (ADR-0059): gemeinsame Typen und Hilfen für den Browser-Dienst.
 */

export interface BrowserServiceOptions {
  dataDir: string;
  /** Zusätzliche Test-Origins aus der Config. */
  extraOrigins?: string[];
  /** Ports der laufenden, registrierten Workspace-Services einer Session. */
  portsFor: (sessionId: string) => Promise<number[]>;
  /** EPIC-P119 T119.6 (ADR-0156): der eigene Port des Hubs — ein Befehl, der ihn nennt, öffnet ihn nicht. Ohne Angabe: nichts ausgeschlossen (nur Tests). */
  hubPort?: number;
  maxContexts?: number;
  /** Ownership-Cleanup: Contexts beendeter/archivierter/gelöschter Sessions werden vom Reaper geschlossen. */
  isActive?: (sessionId: string) => boolean;
  /** false = sichtbares Fenster auf dem Host (braucht Anzeige); Standard true. */
  headless?: boolean;
  /** Test-Naht: eigener Launcher statt Playwright. */
  launcher?: () => Promise<Browser>;
}

export interface Live {
  context: BrowserContext;
  page: Page;
  viewport: BrowserViewportName;
  allowed: Set<string>;
  log: BrowserLogEntry[];
  openedAt: string;
  lastUsed: number;
  lastFrame: { at: number; seq: number; data: Buffer } | null;
  seq: number;
}

export interface ActiveTest {
  runId: string;
  controller: AbortController;
  context: BrowserContext;
}

export const now = () => new Date().toISOString();
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Start-Optionen; sichtbar oder unsichtbar, die Netz-/Zielgrenzen sind in beiden Modi gleich. */
export function chromiumLaunchOptions(headless: boolean): { headless: boolean; args: string[] } {
  return {
    headless,
    // Netzwerkebene zusätzlich zur Request-Prüfung: nur Loopback wird aufgelöst (DNS-Rebinding, Exfiltration).
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost", "--disable-background-networking", "--no-first-run"],
  };
}
