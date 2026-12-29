import type { SideStatus } from "@ancientvoid/contracts";
import { isTabIconName, type TabIconName } from "../TabIcon.tsx";
import type { AppEntry } from "../../features/apps/domain/types.ts";
import { parseAppHash, type ListPage } from "../route.ts";
import type { HubStatus } from "../shell/hub-status.ts";
import { TITLES } from "../shell/ToolPane.tsx";
import { projectName } from "../project-name.ts";
import { statusLabel } from "../../features/session/domain/status-label.ts";
import { subjectOf } from "./phone-windows.ts";
import { tApp, type AppI18nKey } from "../i18n.ts";
import type { StandLabel } from "@ancientvoid/contracts";

/** EPIC-P123 T123.5: das Wort zum Etikett einer Session. Die App trägt es im eigenen Katalog, weil `app/` keine Feature-Texte liest (ADR-0165). */
const STAND_KEY: Record<StandLabel, AppI18nKey> = {
  approval: "windows.stand_approval",
  "workdir-missing": "windows.stand_workdir_missing",
  error: "windows.stand_error",
  working: "windows.stand_working",
  done: "windows.stand_done",
  "ci-red": "windows.stand_ci_red",
  "no-pr": "windows.stand_no_pr",
  "pr-open": "windows.stand_pr_open",
  uncommitted: "windows.stand_uncommitted",
  merged: "windows.stand_merged",
  unknown: "windows.stand_unknown",
  ready: "windows.stand_ready",
};

/** Kartenmodell der Fensterübersicht am Handy (aus PhoneWindows.tsx, T112.121). */
const PAGE_ICON: Partial<Record<ListPage, TabIconName>> = {
  dashboard: "uebersicht",
  new: "neu",
  settings: "einstellungen",
  approvals: "bericht",
  status: "bericht",
  media: "medien",
  vault: "notizen",
  swarms: "swarms",
  fabric: "fabric",
  automationen: "automationen",
  statistics: "bericht",
  terminal: "terminal",
  releasenotes: "verlauf",
  pentest: "scan",
  mockups: "entwuerfe",
};

export interface Card {
  icon: TabIconName;
  kind: string;
  title: string;
  state: string | null;
  /** „Du bist dran“: Rückfrage oder Freigabe offen. */
  call: boolean;
  line: string | null;
  /** EPIC-P123 T123.7: Nebenstatus einer Session (Hintergrundläufe mit Herkunft und Ende) — die Marke zeichnet PhoneWindows. */
  side: SideStatus | null;
}

export function describe(hash: string, hub: Pick<HubStatus, "sessions" | "questionSessions">, apps: readonly Pick<AppEntry, "id" | "name" | "icon">[] = []): Card {
  const route = parseAppHash(hash || "#/");
  if (route.view === "tail") {
    const s = hub.sessions.find((x) => x.id === route.sessionId);
    const call = s ? s.status === "waiting_approval" || hub.questionSessions.includes(s.id) : false;
    return {
      icon: route.browser ? "browser" : route.tab === "graph" ? "graph" : route.tab === "datei" ? "datei" : "chat",
      kind: route.browser ? tApp("windows.kind_browser") : tApp("windows.kind_session"),
      title: s ? s.title ?? projectName(s.project) : route.sessionId.slice(0, 8),
      // EPIC-P123 T123.5: das vom Hub gelieferte Etikett sagt mehr als der Ausführungszustand; fehlt es (älterer Hub), gilt der Zustand.
      state: call ? tApp("windows.your_turn") : s ? (s.stand ? tApp(STAND_KEY[s.stand.label]) : statusLabel(s.status)) : null,
      call,
      line: s?.lastActivity?.text ?? null,
      side: s ? (s.sideStatus ?? null) : null,
    };
  }
  if (route.view === "list") {
    const swarm = subjectOf(hash).startsWith("swarm:");
    return {
      icon: PAGE_ICON[route.page] ?? "uebersicht",
      kind: swarm ? tApp("windows.kind_swarm") : tApp("windows.kind_page"),
      title: route.page === "dashboard" ? tApp("dock.start") : TITLES[route.page] ?? route.page,
      state: null,
      call: false,
      line: null,
      side: null,
    };
  }
  // EPIC-P115: die Karte einer App-Seite trägt Symbol und Namen des Eintrags.
  if (route.view === "app") {
    const app = apps.find((entry) => entry.id === route.appId);
    return { icon: app && isTabIconName(app.icon) ? app.icon : "browser", kind: tApp("windows.kind_page"), title: app?.name ?? tApp("shell.area_apps"), state: null, call: false, line: null, side: null };
  }
  return { icon: "datei", kind: tApp("windows.kind_page"), title: hash.slice(2) || tApp("dock.start"), state: null, call: false, line: null, side: null };
}
