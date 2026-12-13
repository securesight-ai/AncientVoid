import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import type { LastSession } from "../../../shared/session/current.ts";
import { overviewApi, overviewRemoteHost, overviewSeen, overviewShell, useOpenWindows, targetKey } from "./frame.ts";
import { subscribeOverviewFilter } from "./filter.ts";
import { compareByActivity, sessionsForOverview } from "./session-list.ts";
import { compareQueue, pendingFor, quietOpen, SECTION_ORDER, SECTION_TITLE, sectionOf, type Section } from "./queue.ts";
import { totalCostText } from "../domain/metrics.ts";
import { projectName } from "../domain/project-name.ts";
import { filterWithHits, hitKey, hitsBySession, type ContentHit } from "../domain/content-hits.ts";
import { formatUsd, todayKey, hostLabel } from "../domain/format.ts";
import { matchesSession } from "../domain/match.ts";
import type { OverviewApproval, OverviewHost, OverviewProject, OverviewSession } from "./ports.ts";

/** Deeplink `#/gefunden` (entspricht app/route FOUND_HASH_ALIAS; kein Feature→app-Import). */
const FOUND_HASH_ALIAS = "#/gefunden";

const RECENT_LIMIT = 15;
const QUIET_KEY = "ancientvoid.overview.quietOpen";
type OverviewView = "sessions" | "projects" | "hosts" | "discovery";
const VIEW_KEY = "ancientvoid.overviewView";
export const OVERVIEW_VIEWS = ["sessions", "projects", "hosts"] as const;
export const OVERVIEW_VIEW_TITLE: Record<(typeof OVERVIEW_VIEWS)[number], string> = {
  sessions: t("common.sessions_cap"),
  projects: t("common.projects"),
  hosts: t("common.hosts"),
};

function section(s: OverviewSession): Section {
  const seen = overviewSeen();
  return sectionOf(s, seen.isUnseen(seen.key(s.hostId ?? "", s.id), s.lastSeq));
}

function sessionKey(s: OverviewSession): string {
  return overviewSeen().key(s.hostId ?? "", s.id);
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

export function useOverview(props: OverviewProps) {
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
  const api = overviewApi();
  const windowKeys = new Set(Object.values(useOpenWindows()).map((e) => targetKey(e.target)));
  const hasSessions = sessions.length > 0;
  useEffect(() => {
    document.querySelector(".session-card[aria-current]")?.scrollIntoView?.({ block: "nearest" });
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
  const [statusFilter, setStatusFilter] = useState(() => sessionStorage.getItem("ancientvoid.overviewFilter") ?? "all");
  useEffect(() => subscribeOverviewFilter((filter) => setStatusFilter(String(filter ?? "all"))), []);
  const [view, setView] = useState<OverviewView>(() => {
    const v = sessionStorage.getItem(VIEW_KEY);
    return v === "projects" || v === "hosts" || v === "discovery" ? v : "sessions";
  });
  const setOverviewView = (v: OverviewView) => {
    sessionStorage.setItem(VIEW_KEY, v);
    setView(v);
  };
  useEffect(() => {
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
    if (q.length < 2) {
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
  useEffect(() => overviewShell().registerField("session_filter", { get: () => queryRef.current, set: setQuery }), []);
  useEffect(() => {
    const seen = overviewSeen();
    seen.init(sessions.map((s) => ({ key: seen.key(s.hostId ?? "", s.id), lastSeq: s.lastSeq })));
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
    () => sessions.filter((s) => !deleted.has(sessionKey(s))).map((s) => (override[s.id] ? { ...s, ...override[s.id] } : s)),
    [sessions, override, deleted],
  );
  const visible = useMemo(() => {
    const base = sessionsForOverview(withOverride, showArchived)
      .filter((s) => (hostFilter ? (s.hostId ?? "local") === hostFilter : true))
      .filter((s) =>
        showArchived ||
        (statusFilter === "waiting"
          ? sectionOf(s) === "braucht" /* i18n-ignore: Daten-Key */
          : statusFilter === "active"
            ? section(s) === "aktiv" /* i18n-ignore: Daten-Key */ || section(s) === "braucht" /* i18n-ignore: Daten-Key */
            : true),
      );
    return filterWithHits(base, (x) => matchesSession(x, query.trim()), contentHits);
  }, [withOverride, showArchived, query, statusFilter, hostFilter, contentHits]);
  const sorted = useMemo(() => [...visible].sort(compareByActivity), [visible]);
  const selectedVisible = sorted.filter((s) => selected.has(sessionKey(s)));
  const [decided, setDecided] = useState<Set<string>>(new Set());
  const open = useMemo(() => approvals.filter((a) => !decided.has(a.id)), [approvals, decided]);
  const sections = useMemo(() => {
    const out: Record<Section, OverviewSession[]> = { braucht: [], aktiv: [], pins: [], zuletzt: [] };
    for (const s of sorted) out[showArchived ? "zuletzt" /* i18n-ignore: Daten-Key */ : section(s)].push(s);
    out.braucht.sort(compareQueue((s) => (overviewRemoteHost(s.hostId) ? null : (pendingFor(open, s.id)?.timeoutAt ?? null))));
    return out;
  }, [sorted, showArchived, open]);
  const [quietChoice, setQuietChoice] = useState<boolean | null>(() => {
    const v = localStorage.getItem(QUIET_KEY);
    return v === null ? null : v === "1";
  });
  const counts = { braucht: sections.braucht.length, aktiv: sections.aktiv.length, pins: sections.pins.length, zuletzt: sections.zuletzt.length };
  const quietShown = quietOpen(quietChoice, counts, showArchived || query.trim() !== "" || hostFilter !== null || statusFilter === "recent");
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
        const key = sessionKey(s);
        try {
          await api.forHost(s.hostId).deleteSession(s.id);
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
    sessions,
    hosts,
    onOpen,
    pendingApprovals,
    onOpenApprovals,
    lastSession,
    probeAvailable,
    tileNos,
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
    quietShown,
    moved,
    todayCost,
    archivedCount,
    archive,
    pin,
    remove,
    deleteAsk,
    setDeleteAsk,
    removeConfirmed,
    RECENT_LIMIT,
    QUIET_KEY,
    sessionKey,
    SECTION_ORDER,
    SECTION_TITLE,
    hitKey,
    remoteHost: overviewRemoteHost,
    hostLabel,
  };
}
