import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { registerShortcut } from "../../../shared/shortcuts/registry.ts";
import type { ApprovalRequest, FleetHost, SessionRecord } from "../../../shared/api.ts";
import { hostApi, remoteHost } from "../../../shared/api.ts";
import { graphHash } from "../../../app/route.ts";
import { HandoverModal } from "../../session/Handover.tsx";
import { TabIcon } from "../../../shared/TabIcon.tsx";
import { CardDecision } from "../../approvals/Approvals.tsx";
import { loadTail } from "../../session/tail-cache.ts";
import { runProgress } from "../../session/run-progress.ts";
import { metricView } from "../../../shared/metrics.ts";
import { ago } from "../../../shared/status.ts";
import { StatusDot } from "../../../shared/StatusDot.tsx";
import { VcsRail } from "../../vcs/VcsRail.tsx";
import { isUnseen, seenKey } from "../../../shared/seen.ts";
import { projectName } from "../../../shared/project-name.ts";
import { decidableOnCard } from "../application/queue.ts";
import { formatUsd, hostLabel } from "../domain/format.ts";
import type { ContentHit } from "../domain/content-hits.ts";

function planOf(session: SessionRecord): { done: number; total: number } | null {
  const tail = loadTail(remoteHost(session.hostId) ?? "local", session.id);
  if (!tail || (tail.events.at(-1)?.seq ?? 0) < session.lastSeq) return null;
  const progress = runProgress(tail.events, session.status);
  return progress && progress.source === "todos" && progress.total > 0 ? { done: progress.done, total: progress.total } : null;
}

export function SessionRow({
  session,
  hosts,
  onOpen,
  isLast,
  inWindow,
  tileNo,
  approval,
  onDecided,
  moved,
  onArchive,
  onPin,
  onDelete,
  hit,
  selection,
}: {
  /** EPIC-P34 T34.10: die Session läuft in einem eigenen Fenster. */
  inWindow: boolean;
  /** EPIC-P86 T86.7: Nummer der Kachel, in der diese Session rechts offen ist (undefined = keine). */
  tileNo: number | undefined;
  /** EPIC-P43 T43.3: die offene Anfrage dieser Session (nur eigener Hub). */
  approval: ApprovalRequest | null;
  onDecided: (approvalId: string) => void;
  /** Die Karte hat gerade die Gruppe gewechselt (Bewegung „Wandern“). */
  moved: boolean;
  session: SessionRecord;
  hosts: FleetHost[];
  onOpen: (s: SessionRecord, opts?: { newTile?: boolean; seq?: number; seqAt?: number }) => void;
  hit?: ContentHit;
  isLast: boolean;
  onArchive: (s: SessionRecord) => void;
  onPin: (s: SessionRecord) => void;
  onDelete: (s: SessionRecord) => void;
  selection?: { checked: boolean; disabled: boolean; toggle: (checked: boolean) => void };
}) {
  const waiting = session.status === "waiting_approval";
  const glow = session.status === "working" ? "st-working" : waiting ? "st-waiting" : "";
  const unseen = isUnseen(seenKey(session.hostId ?? "", session.id), session.lastSeq);
  const project = projectName(session.project);
  const question = (approval?.tool?.questions?.length ?? 0) > 0;
  const plan = useMemo(() => (session.status === "working" ? planOf(session) : null), [session.id, session.status, session.lastSeq]);
  // Kleinkram-Regel 3: Zeilenaktionen erscheinen beim Überfahren, bei Fokus oder langem Drücken
  // (Touch: Kontextmenü-Geste) und stehen zusätzlich im Menü „⋯“ der Karte.
  const [actionsOpen, setActionsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen && !actionsOpen) return;
    // EPIC-P51 T51.5: Esc über die Shortcut-Registry; Tipp daneben bleibt ein lokaler Listener.
    const off = registerShortcut("overview.menu-close", (e) => {
      e.preventDefault();
      setMenuOpen(false);
      setActionsOpen(false);
    });
    const onDown = (e: PointerEvent) => {
      if (!cardRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
        setActionsOpen(false);
      }
    };
    window.addEventListener("pointerdown", onDown);
    return () => {
      off();
      window.removeEventListener("pointerdown", onDown);
    };
  }, [menuOpen, actionsOpen]);
  const focus = session.focus?.text ?? session.title;
  const name = focus ?? project;
  const [handoverOpen, setHandoverOpen] = useState(false);
  const actions: { label: string; run: () => void; danger?: boolean; pressed?: boolean }[] = [
    { label: t("common.repo_graph"), run: () => (location.hash = graphHash(session.id, remoteHost(session.hostId))) },
    { label: session.pinned ? t("common.detach") : t("common.pin"), run: () => void onPin(session), pressed: session.pinned === true },
    // 2026-11-12 (Nutzerwunsch, ADR-0039): Übergabe aus der Karte heraus — der
    // Hub parkt die Quelle beim Übergeben (kein doppeltes Weiterlaufen).
    ...(!session.archived ? [{ label: t("common.handover_progress"), run: () => setHandoverOpen(true) }] : []),
    { label: session.archived ? t("common.unarchive") : t("common.archive_btn"), run: () => void onArchive(session) },
    ...(session.archived ? [{ label: t("common.delete"), run: () => onDelete(session), danger: true }] : []),
  ];
  return (
    <div
      ref={cardRef}
      class={`card session-card ${glow}${unseen ? " unseen" : ""}${isLast ? " last-active" : ""}${moved ? " mv-wander" : ""}${actionsOpen ? " actions-open" : ""}`}
      aria-current={isLast ? "true" : undefined}
      tabIndex={-1}
      onKeyDown={(e) => {
        // EPIC-P51 T51.6: Roving — ↑/↓ bewegen den Fokus zwischen Karten
        // (Karte selbst fokussierbar; innere Buttons bleiben Tab erreichbar).
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        const cards = [...document.querySelectorAll<HTMLElement>(".session-card")];
        const idx = cards.findIndex((c) => c === cardRef.current || c.contains(document.activeElement));
        if (idx === -1) return;
        const next = cards[idx + (e.key === "ArrowDown" ? 1 : -1)];
        if (!next) return;
        e.preventDefault();
        next.focus();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        setActionsOpen(true);
      }}
    >
      <button
        class="session-open"
        type="button"
        onClick={(ev) => onOpen(session, { newTile: ev.ctrlKey || ev.metaKey, ...(hit ? { seq: hit.seq, seqAt: Date.now() } : {}) })}
      >
        <div class="row">
          <strong class={`session-title${focus ? "" : " dim"}`} title={session.originIntent ?? undefined}>{focus ?? (session.adapter === "loop:securesight-factory" ? t("common.factory_observer", { "project": project }) : t("common.no_order", { "project": project }))}</strong>
          {session.handoverFrom && <span class="session-handover-mark" aria-label={t("session.handover_badge")} title={t("session.handover_badge")}>↪</span>}
          <StatusDot status={session.status} question={question} unseen={unseen} />
        </div>
        {session.originIntent && session.originIntent !== focus && (
          <div class="dim session-origin" title={session.originIntent}>{t("session.origin_intent", { text: session.originIntent })}</div>
        )}
        {inWindow && (
          <div >
            <span class="badge-window" title={t("common.bring_front")}>{t("common.own_window")}</span>
          </div>
        )}
        <div class="session-where dim">
          {/* 2026-10-26: host and model are always visible — readable host
           * label (fallback short id), model or the honest "Standardmodell"
           * (no guessed provider). */}
          {session.hostId ? `${hostLabel(hosts ?? [], session.hostId, t("common.this_machine"))} · ` : ""}
          <span data-testid="session-project">{project}</span> · {session.adapter} · {session.model ?? t("common.default_model")}
          {session.costUsd > 0 ? ` · ${metricView(session, "cost", formatUsd, true).text}` : ""}
        </div>
        {hit ? (
          <div class="session-hit">
            <span class="session-hit-chip">{t(hit.count === 1 ? "search.content_chip_one" : "search.content_chip", { n: hit.count })}</span>
          </div>
        ) : null}
        <div class="session-activity">
          {tileNo !== undefined && <span class="card-tile-no" title={t("common.tile_no", { n: tileNo })} data-testid="card-tile-no">{tileNo}</span>}
          <span class="session-activity-text">{session.lastActivity?.text ?? t("common.nothing_yet")}</span>
          <span class="dim session-ago">
            {unseen && <span class="badge new-badge">{t("common.new")}</span>} {ago(session.lastActivity?.at ?? session.updatedAt)}
          </span>
        </div>
        {plan && (
          <div class="card-plan" role="meter" aria-valuemin={0} aria-valuemax={plan.total} aria-valuenow={plan.done} aria-label={t("common.plan_progress")}>
            <span class="card-plan-bar">
              <span class="card-plan-fill" style={{ transform: `scaleX(${plan.total > 0 ? plan.done / plan.total : 0})` }} />
            </span>
            <span class="num dim">
              {t("common.plan")} {plan.done}/{plan.total}
            </span>
          </div>
        )}
      </button>
      {selection && (
        <label class="archive-selection">
          <input type="checkbox" checked={selection.checked} disabled={selection.disabled} onChange={(e) => selection.toggle(e.currentTarget.checked)} />
          <span aria-hidden="true">{t("common.select")}</span>
          <span class="sr-only">{name} {t("common.select_lower")}</span>
        </label>
      )}
      {approval && decidableOnCard(approval) && <CardDecision req={approval} onDecided={() => onDecided(approval.id)} />}
      <div class="session-card-actions">
        {/* ADR-0138: VCS-Kürzel links unten; Housekeeping rechts bleibt wie bisher. */}
        <VcsRail session={session} name={name} />
        <div class="session-card-actions-end">
          {/* EPIC-P48: Repo-Graph dieser Session direkt aus der Übersichtskarte. */}
          <button
            class="link-btn graph-open row-action"
            type="button"
            aria-label={t("common.open_repo_graph", { "name": name })}
            title={t("common.repo_graph")}
            onClick={() => (location.hash = graphHash(session.id, remoteHost(session.hostId)))}
          >
            <TabIcon name="graph" />
          </button>
          <button class="link-btn row-action" type="button" aria-pressed={session.pinned === true} onClick={() => void onPin(session)}>
            {session.pinned ? t("common.detach") : t("common.pin")}
          </button>
          <button class="link-btn row-action" type="button" onClick={() => void onArchive(session)}>
            {session.archived ? t("common.unarchive") : t("common.archive_btn")}
          </button>
          {session.archived && (
            <button class="link-btn danger row-action" type="button" onClick={() => onDelete(session)}>
              {t("common.delete")}
            </button>
          )}
          <span class="row-menu-wrap">
            <button class="link-btn row-menu-btn" type="button" aria-label={t("common.actions_for", { "name": name })} title={t("common.actions")} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((on) => !on)}>
              <TabIcon name={"mehr"} />
            </button>
            {menuOpen && (
              <div class="row-menu" role="menu" aria-label={t("common.actions_for", { "name": name })}>
                {actions.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    role="menuitem"
                    class={a.danger ? "danger" : ""}
                    onClick={() => {
                      setMenuOpen(false);
                      a.run();
                    }}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </span>
        </div>
      </div>
      {handoverOpen && (
        <HandoverModal
          session={session}
          api={hostApi(session.hostId)}
          onClose={() => setHandoverOpen(false)}
          onHandedOver={(created) => {
            setHandoverOpen(false);
            onOpen(created);
          }}
        />
      )}
    </div>
  );
}

/** 2026-10-26: readable host label — the fleet's own label (hostname /
 * tailnet name), falling back to the host id. Never empty, never guessed.
 * 2026-11-21: the id is NOT shortened — host ids are readable slugs
 * ("kaisgamingdesk"), and "kaisgami" was not recognizable as a machine. */
