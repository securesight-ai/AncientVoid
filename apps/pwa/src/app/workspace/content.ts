import { appHash, browserHash, codeHash, fileHash, isAppId, projectFileHash, sessionHash, pageHash, PAGE_SLUG, type CodeTarget, type ListPage } from "../route.ts";

const SESSION_TABS = ["chat", "verlauf", "bericht", "diff", "graph", "git", "datei", "forge", "suche", "code", "umgebung"] as const;
type SessionTab = (typeof SESSION_TABS)[number];
export type WorkspaceContent =
  | { kind: "page"; page: Exclude<ListPage, "dashboard">; vaultFile?: string; vaultTab?: "wissen"; statTab?: "hosts" | "metriken" | "inferenz" | "evaluation"; hash?: string }
  /** `seq`: Fundstelle, an der die Sitzung aufgehen soll (Sitzungsfilter/Suche);
   * `seqAt` macht dieselbe Fundstelle als *neue* Bitte erkennbar — sonst fällt der
   * zweite Tipp auf dieselbe Karte stumm aus. */
  | { kind: "session"; tab: SessionTab; file?: string; code?: CodeTarget; seq?: number; seqAt?: number }
  | { kind: "file"; target: string; path: string; sha?: string }
  | { kind: "search" }
  | { kind: "browser" }
  | { kind: "devices" }
  /** EPIC-P115: eine App-Seite als Karte; `appId` ist eine Kennung aus der Geräteliste. */
  | { kind: "app"; appId: string };

/** Stored UI preferences are untrusted; unknown targets never turn into blank cards. */
export interface TileRef {
  /** Empty for global pages and project files; content identifies those cards. */
  sessionId: string;
  content?: WorkspaceContent;
  hostId?: string;
}

export function parseContent(raw: unknown): WorkspaceContent | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const c = raw as Record<string, unknown>;
  const str = (key: string) => typeof c[key] === "string" ? c[key] as string : undefined;
  if (c.kind === "page" && typeof c.page === "string" && c.page !== "dashboard" && Object.hasOwn(PAGE_SLUG, c.page)) {
    const tab = c.statTab;
    const statTab = c.page === "statistics" && (tab === "hosts" || tab === "metriken" || tab === "inferenz" || tab === "evaluation") ? tab : null;
    return { kind: "page", page: c.page as Exclude<ListPage, "dashboard">, ...(str("vaultFile") ? { vaultFile: str("vaultFile")! } : {}), ...(c.vaultTab === "wissen" ? { vaultTab: "wissen" } : {}), ...(statTab ? { statTab } : {}), ...(str("hash")?.startsWith("#/") ? { hash: str("hash")! } : {}) };
  }
  if (c.kind === "session" && SESSION_TABS.includes(c.tab as SessionTab)) {
    const code = c.code as CodeTarget | undefined;
    const seq = typeof c.seq === "number" && Number.isInteger(c.seq) && c.seq >= 0 ? c.seq : undefined;
    const seqAt = typeof c.seqAt === "number" && Number.isFinite(c.seqAt) ? c.seqAt : undefined;
    return { kind: "session", tab: c.tab as SessionTab, ...(str("file") ? { file: str("file")! } : {}), ...(code && typeof code.path === "string" && (code.line === null || Number.isInteger(code.line)) ? { code: { path: code.path, line: code.line } } : {}), ...(seq !== undefined ? { seq, ...(seqAt !== undefined ? { seqAt } : {}) } : {}) };
  }
  if (c.kind === "file" && str("target") && str("path")) return { kind: "file", target: str("target")!, path: str("path")!, ...(str("sha") ? { sha: str("sha")! } : {}) };
  if (c.kind === "search" || c.kind === "browser" || c.kind === "devices") return { kind: c.kind };
  if (c.kind === "app" && isAppId(c.appId)) return { kind: "app", appId: c.appId };
  return undefined;
}

/** Only routes that can reconstruct this exact view are written to the address bar. */
export function contentHash(ref: TileRef | null | undefined): string {
  if (!ref) return "#/";
  const content = ref.content;
  if (content?.kind === "page") return content.hash ?? pageHash(content.page);
  // EPIC-P46 T46.8: Karten von Dateien aus Projekt-Wurzeln (ohne Session dahinter) — die Route rekonstruiert sie direkt.
  if (content?.kind === "file" && !ref.sessionId && content.target.startsWith("project=")) return projectFileHash(decodeURIComponent(content.target.slice("project=".length)), content.path, ref.hostId);
  if (content?.kind === "browser" && ref.sessionId) return browserHash(ref.sessionId, ref.hostId);
  if (content?.kind === "app") return appHash(content.appId);
  if (content && content.kind !== "session") return "#/";
  if (content?.kind === "session") {
    if (content.code) return codeHash(ref.sessionId, content.code.path, content.code.line, ref.hostId);
    if (content.tab === "datei" && content.file) return fileHash(ref.sessionId, content.file, ref.hostId);
    if (content.tab === "graph" || content.tab === "git" || content.tab === "forge") return `${sessionHash(ref.sessionId, ref.hostId)}/${content.tab}`;
    if (content.tab !== "chat" && content.tab !== "verlauf") return "#/";
  }
  return sessionHash(ref.sessionId, ref.hostId);
}

/** Was die Browser-Historie mit einer Kacheländerung macht.
 *
 * Vor dem Zurück-Knopf der Welt (Handy-Geste, Browser-Leiste, Alt+←) darf nur stehen, was
 * wirklich hintereinander besucht wurde. Eine Ansicht, die in keiner offenen Kachel steckt,
 * ist ein echter Vorwärtsschritt (`pushState`). Ein Fokus-Sprung auf eine Kachel, die diese
 * Ansicht schon zeigt, und das Schließen einer Kachel überschreiben nur die aktuelle Adresse
 * (`replaceState`) — sonst bläht schon jedes Alt+1/2/3 die Historie auf. Nutzerfund
 * 24.11.2026: vorher war jede Änderung `replaceState`, die Historie blieb ganz leer und
 * Zurück warf aus der App oder auf eine uralte Seite. */
export function warVorwaertsSchritt(
  kachelnVorher: number,
  kachelnNachher: number,
  ziel: TileRef | null | undefined,
  offen: (TileRef | null | undefined)[],
): boolean {
  if (kachelnNachher < kachelnVorher) return false; // Kachel geschlossen
  const hash = contentHash(ziel);
  return !offen.some((kachel) => contentHash(kachel) === hash);
}
