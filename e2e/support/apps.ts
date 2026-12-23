import type { Page } from "@playwright/test";
import { E2E_EMBED_ORIGIN } from "./fixtures.ts";

/**
 * EPIC-P115: App-Einträge und Test-Ursprünge für die Specs der Apps (apps-settings, apps-embed, apps-window).
 * `https://draw.example` ist im E2E-Bau zum Einbetten freigegeben (`global-setup.ts`),
 * `https://draw.example.evil` nicht. Beide liefert `context.route` aus, ohne Server und Port
 * (Muster: zugaenge-hinweis.spec.ts); gezählt wird jeder Abruf, auch aus einem Rahmen oder einem neuen Tab.
 */
export const DRAW_ORIGIN = E2E_EMBED_ORIGIN;
export const EVIL_ORIGIN = "https://draw.example.evil";
export const LINK_ORIGIN = "https://link.example";
export const DRAW_PAGE = `Seite von ${DRAW_ORIGIN}`;
export const APP_IDS = {
  draw: "1f0c7a52-6c3e-4b8d-9a21-0d5f4e3c2b10",
  evil: "2a9b3c41-8d7e-4f60-b153-92c8e0a6d4f7",
  link: "3b8d2e70-9c6f-4a15-8e47-1d3f9b5c0a22",
  gone: "4c9e3d81-0d5a-4b26-9f58-2e4d0c7b1f33",
};

export type StoredApp = { id: string; name: string; icon: string; visible: boolean } & (
  | { kind: "external"; url: string }
  | { kind: "embed"; template: "excalidraw"; url: string }
  | { kind: "obsidian"; vault: string; root?: string }
);

type EmbedApp = StoredApp & { kind: "embed" };
type LinkApp = StoredApp & { kind: "external" };

export const DRAW_APP: EmbedApp = { id: APP_IDS.draw, name: "Zeichnung", icon: "browser", visible: true, kind: "embed", template: "excalidraw", url: `${DRAW_ORIGIN}/` };
export const EVIL_APP: EmbedApp = { id: APP_IDS.evil, name: "Nachahmer", icon: "browser", visible: true, kind: "embed", template: "excalidraw", url: `${EVIL_ORIGIN}/` };
export const LINK_APP: LinkApp = { id: APP_IDS.link, name: "Doku", icon: "browser", visible: true, kind: "external", url: `${LINK_ORIGIN}/` };

export type TestOriginHits = Record<string, number>;

export type TestOriginOptions = {
  /** `DENY`: die Seiten verweigern das Einbetten. */
  frameOptions?: "DENY";
  /** Skript, das jede ausgelieferte Seite ausführt — für Nachrichten an das Elternfenster. */
  script?: string;
};

export function serveTestOrigins(app: Page, options: TestOriginOptions = {}): TestOriginHits {
  const hits: TestOriginHits = { [DRAW_ORIGIN]: 0, [EVIL_ORIGIN]: 0, [LINK_ORIGIN]: 0 };
  void app.context().route(/^https:\/\/(draw\.example|draw\.example\.evil|link\.example)\//, (route) => {
    const origin = new URL(route.request().url()).origin;
    hits[origin] = (hits[origin] ?? 0) + 1;
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      ...(options.frameOptions ? { headers: { "x-frame-options": options.frameOptions } } : {}),
      body: `<!doctype html><title>${origin}</title><h1>Seite von ${origin}</h1>${options.script ?? ""}`,
    });
  });
  return hits;
}

/** Schreibt die Geräteliste und lädt die Übersicht frisch. */
export async function seed(app: Page, origin: string, entries: StoredApp[]): Promise<void> {
  await app.evaluate((list) => localStorage.setItem("ancientvoid.apps.v1", JSON.stringify({ version: 1, entries: list })), entries);
  await app.goto(`${origin}/`);
  await app.reload();
}
