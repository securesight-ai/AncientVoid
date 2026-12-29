import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import type { LastSession } from "../../../shared/session/current.ts";
import { useOverviewFrame } from "./frame-context.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { useCardDialog } from "./use-card-dialog.ts";
import { compareByActivity, sessionsForOverview } from "./session-list.ts";
import { leavesEmptyArchive } from "../domain/archive-view.ts";
import { compareQueue, pendingFor, quietOpen, SECTION_ORDER, SECTION_TITLE, sectionOf, type Section } from "./queue.ts";
import { applyOrder, movedOrder } from "../domain/manual-order.ts";
import { totalCostText } from "../domain/metrics.ts";
import { projectName } from "../domain/project-name.ts";
import { filterWithHits, hitKey, hitsBySession, type ContentHit } from "../domain/content-hits.ts";
import { formatUsd, todayKey, hostLabel } from "../domain/format.ts";
import { matchesSession } from "../domain/match.ts";
import type { OverviewApproval, OverviewDisplay, OverviewHost, OverviewProject, OverviewSession, OverviewShell } from "./ports.ts";

/** Deeplink `#/gefunden` (entspricht app/route FOUND_HASH_ALIAS; kein Feature→app-Import). */
const FOUND_HASH_ALIAS = "#/gefunden";

const RECENT_LIMIT = 15;
type OverviewView = "sessions" | "projects" | "hosts" | "discovery";
export const OVERVIEW_VIEWS = ["sessions", "projects", "hosts"] as const;
export const OVERVIEW_VIEW_TITLE: Record<(typeof OVERVIEW_VIEWS)[number], string> = {
  sessions: t("common.sessions_cap"),
  projects: t("common.projects"),
  hosts: t("common.hosts"),
};

function section(display: OverviewDisplay, seen: OverviewShell["seen"], s: OverviewSession, chatProject: string | null): Section {
  return sectionOf(display, s, seen.isUnseen(seen.key(s.hostId ?? "", s.id), s.lastSeq), chatProject);
}

function sessionKey(seen: OverviewShell["seen"], s: OverviewSession): string {
  return seen.key(s.hostId ?? "", s.id);
}

export type OverviewProps = {
  sessions: OverviewSession[];
  hosts?: OverviewHost[];
  onOpen: (session: OverviewSession, opts?: { newTile?: boolean; seq?: number }) => void;
  pendingApprovals?: number;
  approvals?: OverviewApproval[];
  onOpenApprovals?: () => void;
  lastSession?: LastSession | null;
  probeAvailable?: boolean;
  tileNos?: Map<string, number>;
};

/**
 * `embedded` (EPIC-P128 T128.3): das Sessions-Modal nutzt denselben Stand neben der Übersicht. Es filtert nur lokal,
 * übernimmt keinen Statusfilter und lässt Scrollposition und Textfeld-Anmeldung der Übersicht in Ruhe.
 */
export function useOverview(props: OverviewProps, { embedded = false }: { embedded?: boolean } = {}) {
  const overviewFrame = useOverviewFrame();
  const {
    sessions,
    hosts = [],
    onOpen,
    pendingApprovals = 0,
    approvals = [],
    onOpenApprovals,
    lastSession = null,
    probeAvailable = false,
    tileNos,
  } = props;
  const api = overviewFrame.api;
  const windowKeys = new Set(Object.values(overviewFrame.useOpenWindows()).map((e) => overviewFrame.targetKey(e.target)));
  const deskNos = overviewFrame.useSessionsElsewhere();
  const hasSessions = sessions.length > 0;
  useEffect(() => {
    if (!embedded) document.querySelector(".session-card[aria-current]")?.scrollIntoView?.({ block: "nearest" });
  }, [lastSession?.sessionId, hasSessions]);
  const [showArchived, setShowArchived] = useState(false);
  const [override, setOverride] = useState<Record<string, Partial<OverviewSession>>>({});
  const [actionError, setActionError] = useState("");
  const [deleted, setDeleted] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const deleteInFlight = useRef(false);
  const [query, setQuery] = useState("");
  const [contentHits, setContentHits] = useState<Map<string, ContentHit>>(new Map());
  const [contentTotal, setContentTotal] = useState<number | null>(null);
  const contentSeq = useRef(0);
  const [allRecent, setAllRecent] = useState(false);
  const [statusFilter, setStatusFilter] = useState(() => (embedded ? "all" : overviewFrame.prefs.statusFilter()));
  useEffect(() => (embedded ? undefined : overviewFrame.filter.subscribe((filter) => setStatusFilter(String(filter ?? "all")))), []);
  const [view, setView] = useState<OverviewView>(() => {
    const v = embedded ? null : overviewFrame.prefs.view();
    return v === "projects" || v === "hosts" || v === "discovery" ? v : "sessions";
  });
  const setOverviewView = (v: OverviewView) => {
    overviewFrame.prefs.setView(v);
    setView(v);
  };
  useEffect(() => {
    if (embedded) return;
    const apply = () => {
      if (location.hash === FOUND_HASH_ALIAS) setView("discovery");
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);
  const [hostFilter, setHostFilter] = useState<string | null>(null);
  const [projects, setProjects] = useState<OverviewProject[] | null>(null);
  const [projectsWarning, setProjectsWarning] = useState("");
  useEffect(() => {
    if (view !== "projects") return;
    let alive = true;
    api
      .projects()
      .then((r) => {
        if (!alive) return;
        setProjects(r.projects);
        setProjectsWarning(r.warnings.join(" · "));
      })
      .catch((err: unknown) => {
        if (alive) setProjectsWarning(err instanceof Error ? err.message : t("common.projects_unreachable"));
      });
    return () => {
      alive = false;
    };
  }, [view, api]);
  useEffect(() => {
    const q = query.trim();
    if (embedded || q.length < 2) {
      contentSeq.current += 1;
      setContentHits(new Map());
      setContentTotal(null);
      return;
    }
    const seq = ++contentSeq.current;
    const timer = setTimeout(() => {
      api
        .searchAll({ q, scope: "sessions", limit: 60 })
        .then((r) => {
          if (seq !== contentSeq.current) return;
          setContentHits(hitsBySession(r.sessions));
          setContentTotal(r.sessionTotal);
        })
        .catch(() => {
          if (seq !== contentSeq.current) return;
          setContentHits(new Map());
          setContentTotal(null);
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [query, api]);

  const queryRef = useRef(query);
  queryRef.current = query;
  useEffect(() => embedded ? undefined : overviewFrame.shell.registerField("session_filter", { get: () => queryRef.current, set: setQuery }), []);
  const [readRevision, setReadRevision] = useState(0);
  useEffect(() => {
    const seen = overviewFrame.shell.seen;
    const refresh = () => setReadRevision((n) => n + 1);
    seen.init(sessions.map((s) => ({ key: seen.key(s.hostId ?? "", s.id), lastSeq: s.lastSeq })));
    refresh();
    return seen.subscribe(refresh);
  }, []);

  useEffect(() => {
    setOverride((prev) => {
      const next: Record<string, Partial<OverviewSession>> = {};
      for (const [id, patch] of Object.entries(prev)) {
        const server = sessions.find((s) => s.id === id);
        if (server && Object.entries(patch).some(([k, v]) => server[k as keyof OverviewSession] !== v)) next[id] = patch;
      }
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
  }, [sessions]);
  const withOverride = useMemo(
    () => sessions.filter((s) => !deleted.has(sessionKey(overviewFrame.shell.seen, s))).map((s) => (override[s.id] ? { ...s, ...override[s.id] } : s)),
    [sessions, override, deleted],
  );
  const cardDialog = useCardDialog(withOverride, deleted, (s) => sessionKey(overviewFrame.shell.seen, s));
  // Der Ordner der Chat-Flaeche: Unterhaltungen darin bekommen ihre eigene Gruppe.
  const chatProject = overviewFrame.chatProject?.() ?? null;

  // Re-render when someone set a new order by dragging.
  const [orderRevision, setOrderRevision] = useState(0);
  const visible = useMemo(() => {
    const base = sessionsForOverview(withOverride, showArchived)
      .filter((s) => (hostFilter ? (s.hostId ?? "local") === hostFilter : true))
      .filter((s) =>
        showArchived ||
        (statusFilter === "waiting"
          ? section(overviewFrame.display, overviewFrame.shell.seen, s, chatProject) === "braucht" /* i18n-ignore: Daten-Key */
          : statusFilter === "active"
            ? section(overviewFrame.display, overviewFrame.shell.seen, s, chatProject) === "aktiv" /* i18n-ignore: Daten-Key */ ||
              section(overviewFrame.display, overviewFrame.shell.seen, s, chatProject) === "braucht" /* i18n-ignore: Daten-Key */
            : true),
      );
    return filterWithHits(base, (x) => matchesSession(x, query.trim()), contentHits);
  }, [withOverride, showArchived, query, statusFilter, hostFilter, contentHits, readRevision, chatProject]);
  const sorted = useMemo(() => [...visible].sort(compareByActivity), [visible]);
  const selectedVisible = sorted.filter((s) => selected.has(sessionKey(overviewFrame.shell.seen, s)));
  const [decided, setDecided] = useState<Set<string>>(new Set());
  const open = useMemo(() => approvals.filter((a) => !decided.has(a.id)), [approvals, decided]);
  const sections = useMemo(() => {
    const out: Record<Section, OverviewSession[]> = { braucht: [], aktiv: [], pins: [], chat: [], fertig: [], zuletzt: [] };
    for (const s of sorted) out[showArchived ? "zuletzt" /* i18n-ignore: Daten-Key */ : section(overviewFrame.display, overviewFrame.shell.seen, s, chatProject)].push(s);
    out.braucht.sort(compareQueue((s) => (remoteHost(s.hostId) ? null : (pendingFor(open, s.id)?.timeoutAt ?? null))));
    // A hand-made order (drag and drop) wins in the chat group; see domain/manual-order.ts.
    out.chat = applyOrder(out.chat, overviewFrame.prefs.sessionOrder?.("chat") ?? [], (x) => sessionKey(overviewFrame.shell.seen, x));
    return out;
  }, [sorted, showArchived, open, chatProject, orderRevision]);

  const moveSessionWithin = (key: Section, gezogen: string, ziel: string) => {
    const stellen = sections[key].map((x) => sessionKey(overviewFrame.shell.seen, x));
    const nachher = movedOrder(stellen, gezogen, ziel);
    if (nachher.join("|") === stellen.join("|")) return;
    overviewFrame.prefs.setSessionOrder?.(key, nachher);
    setOrderRevision((n) => n + 1);
  };
  const [quietChoice, setQuietChoiceState] = useState<boolean | null>(() => overviewFrame.prefs.quietChoice());
  const setQuietChoice = (open: boolean) => {
    overviewFrame.prefs.setQuietChoice(open);
    setQuietChoiceState(open);
  };
  const counts = SECTION_ORDER.reduce((alle, key) => ({ ...alle, [key]: sections[key].length }), {} as Record<Section, number>);
  const quietShown = quietOpen(quietChoice ?? (embedded ? true : null), counts, showArchived || query.trim() !== "" || hostFilter !== null || statusFilter === "recent");
  const [collapsed, setCollapsed] = useState(() => new Set(SECTION_ORDER.filter((key) => !overviewFrame.prefs.sectionOpen(key))));
  // Die Gruppenreihenfolge: gespeichert, fehlende Gruppen hinten an, unbekannte vorn weg.
  const [sectionOrder, setSectionOrderState] = useState<Section[]>(() => {
    const gespeichert = overviewFrame.prefs.sectionOrder?.() ?? [];
    const bekannte = SECTION_ORDER.filter((key) => gespeichert.includes(key));
    return [...bekannte, ...SECTION_ORDER.filter((key) => !bekannte.includes(key))];
  });
  const moveSection = (key: Section, richtung: -1 | 1) => {
    const aktuell = sectionOrder.indexOf(key);
    const ziel = aktuell + richtung;
    if (aktuell === -1 || ziel < 0 || ziel >= sectionOrder.length) return;
    const nachste = [...sectionOrder];
    [nachste[aktuell], nachste[ziel]] = [nachste[ziel]!, nachste[aktuell]!];
    setSectionOrderState(nachste);
    overviewFrame.prefs.setSectionOrder?.(nachste);
  };
  const foldedSection = (key: Section) => !showArchived && !query.trim() && (key === "zuletzt" ? !quietShown : collapsed.has(key));
  const toggleSection = (key: Section) => {
    if (key === "zuletzt") return setQuietChoice(!quietShown);
    const next = new Set(collapsed);
    if (!next.delete(key)) next.add(key);
    overviewFrame.prefs.setSectionOpen(key, !next.has(key));
    setCollapsed(next);
  };
  const lastSection = useRef(new Map<string, Section>());
  const moved = useRef(new Set<string>());
  for (const key of SECTION_ORDER)
    for (const s of sections[key]) {
      const id = `${s.hostId ?? ""}:${s.id}`;
      const before = lastSection.current.get(id);
      if (before !== undefined && before !== key) moved.current.add(id);
      lastSection.current.set(id, key);
    }

  const today = useMemo(() => sessions.filter((s) => s.createdAt.slice(0, 10) === todayKey()), [sessions]);
  const todayCost = today.some((s) => s.metrics && s.metrics.cost !== "unknown") ? totalCostText(today, formatUsd) : null;
  const archivedCount = withOverride.filter((s) => s.archived === true).length;
  // Nutzerentscheid 21.12.2026 (Regel: leavesEmptyArchive). `archivedSeen` hält den Stand des
  // vorigen Renders — nur der Wechsel von „etwas“ zu „nichts“ schaltet um, nicht das Öffnen
  // eines leeren Archivs. Die Auswahl wird wie beim Chip-Klick geleert.
  const archivedSeen = useRef(archivedCount);
  useEffect(() => {
    const before = archivedSeen.current;
    archivedSeen.current = archivedCount;
    if (leavesEmptyArchive(showArchived, before, archivedCount)) {
      setSelected(new Set());
      setShowArchived(false);
    }
  }, [archivedCount, showArchived]);

  const change = async (session: OverviewSession, patch: Partial<OverviewSession>, call: () => Promise<unknown>) => {
    setOverride((prev) => ({ ...prev, [session.id]: { ...prev[session.id], ...patch } }));
    try {
      await call();
      setActionError("");
    } catch (err) {
      setOverride((prev) => ({ ...prev, [session.id]: {} }));
      setActionError(err instanceof Error ? err.message : t("common.change_failed"));
    }
  };
  const archive = (s: OverviewSession) =>
    change(s, { archived: !s.archived }, () => api.forHost(s.hostId).setArchived(s.id, !s.archived));
  const pin = (s: OverviewSession) =>
    change(s, { pinned: !s.pinned }, () => api.forHost(s.hostId).setSessionMeta(s.id, { pinned: !s.pinned }));
  // ADR-0162: „erledigt“ setzt und hebt nur ein Mensch. Das Etikett selbst leitet der Hub neu ab, sobald die Liste kommt.
  const done = (s: OverviewSession, next: boolean) =>
    change(s, { doneAt: next ? new Date().toISOString() : null }, () => api.forHost(s.hostId).setDone(s.id, next));
  const [deleteAsk, setDeleteAsk] = useState<OverviewSession[] | null>(null);
  const remove = (targets: OverviewSession[]) => {
    if (deleteInFlight.current || targets.length === 0) return;
    setDeleteAsk(targets);
  };
  const removeConfirmed = async () => {
    const targets = deleteAsk ?? [];
    setDeleteAsk(null);
    if (deleteInFlight.current || targets.length === 0) return;
    deleteInFlight.current = true;
    setDeleting(true);
    setActionError("");
    const failures: string[] = [];
    try {
      for (const s of targets) {
        const key = sessionKey(overviewFrame.shell.seen, s);
        try {
          await api.forHost(s.hostId).deleteSession(s.id, !s.archived && !["stopped", "error", "parked"].includes(s.status));
          setDeleted((prev) => new Set(prev).add(key));
          setSelected((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : t("common.delete_failed");
          failures.push(t("common.confirm_name_message", { name: s.title ?? projectName(s.project), message }));
        }
      }
      if (failures.length) setActionError(t("common.delete_fail", { failed: failures.length, total: targets.length, failures: failures.join(" · ") }));
    } finally {
      deleteInFlight.current = false;
      setDeleting(false);
    }
  };

  return {
    ...cardDialog,
    sessions,
    hosts,
    onOpen,
    pendingApprovals,
    onOpenApprovals,
    lastSession,
    probeAvailable,
    tileNos,
    deskNos,
    windowKeys,
    showArchived,
    setShowArchived,
    actionError,
    selected,
    setSelected,
    deleting,
    query,
    setQuery,
    contentHits,
    contentTotal,
    allRecent,
    setAllRecent,
    statusFilter,
    setStatusFilter,
    view,
    setOverviewView,
    hostFilter,
    setHostFilter,
    projects,
    projectsWarning,
    withOverride,
    visible,
    sorted,
    selectedVisible,
    open,
    decided,
    setDecided,
    sections,
    quietChoice,
    setQuietChoice,
    counts,
    foldedSection,
    sectionOrder,
    moveSection,
    moveSessionWithin,
    toggleSection,
    moved,
    todayCost,
    archivedCount,
    archive,
    pin,
    done,
    remove,
    deleteAsk,
    setDeleteAsk,
    removeConfirmed,
    RECENT_LIMIT,
    sessionKey: (s: OverviewSession) => sessionKey(overviewFrame.shell.seen, s),
    SECTION_ORDER,
    SECTION_TITLE,
    hitKey,
    remoteHost: remoteHost,
    hostLabel,
  };
}

export type OverviewModel = ReturnType<typeof useOverview>;
