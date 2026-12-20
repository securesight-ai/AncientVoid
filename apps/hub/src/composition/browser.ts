/**
 * EPIC-P106 T106.24 — Composition-Bindung für den Browser-Arbeitsplatz (ADR-0059, ADR-0146): baut den
 * Playwright-Dienst (vorher in legacy.ts). Ziele sind die Loopback-Ports der laufenden Workspace-Services und
 * der laufenden Befehle (ADR-0156) plus config.browserOrigins; Contexts beendeter Sessions räumt der Dienst selbst ab.
 */
import { createBrowserFeature, type BrowserFeature } from "../features/browser/index.ts";
import { BrowserService } from "../features/browser/infrastructure/browser-service.ts";

interface SessionView {
  workspaceStatus(id: string): Promise<{ services?: readonly { state: string; port: number | null }[] } | null>;
  get(id: string): { archived?: boolean; status: string } | undefined;
}

export function wireBrowserService(input: { dataDir: string; extraOrigins: string[]; headless: boolean; hubPort: number; sessions: SessionView }): BrowserService {
  const { sessions } = input;
  return new BrowserService({
    dataDir: input.dataDir,
    extraOrigins: input.extraOrigins,
    headless: input.headless,
    // EPIC-P119 T119.6 (ADR-0156): Ports laufender Befehle kommen über followActions (Code-Routen); der eigene Port des Hubs bleibt ausgeschlossen.
    hubPort: input.hubPort,
    portsFor: async (id) => ((await sessions.workspaceStatus(id).catch(() => null))?.services ?? []).filter((s) => s.state === "ready" && s.port !== null).map((s) => s.port as number),
    isActive: (id) => {
      const rec = sessions.get(id);
      return Boolean(rec) && !rec!.archived && !["stopped", "error"].includes(rec!.status);
    },
  });
}

/** Composition Root: Feature mit Dienst oder ohne (dann 501). */
export function wireBrowser(input: { service: BrowserService | undefined }): BrowserFeature {
  return createBrowserFeature({ service: input.service ?? null });
}

/** Für HubAppDeps: HubAppDeps holt Feature-Typen nur über die Composition (D3). */
export type { BrowserService };
