import { stripChatStyleMarker } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { useOverviewFrame } from "../application/frame-context.ts";
import type { OverviewApproval, OverviewHost, OverviewSession } from "../application/ports.ts";
import { metricView } from "../domain/metrics.ts";
import { ago } from "../domain/ago.ts";
import { projectName } from "../domain/project-name.ts";
import { decidableOnCard } from "../application/queue.ts";
import { formatUsd, hostLabel } from "../domain/format.ts";
import type { CardDialog } from "../application/use-card-dialog.ts";
import type { ContentHit } from "../domain/content-hits.ts";
import { StatusDot } from "./StatusDot.tsx";
import { SideMarks } from "./SideMarks.tsx";
import { StandLine } from "./StandLine.tsx";
import { cardMenuOpensBelow } from "./card-menu.ts";
import { TabIcon } from "./TabIcon.tsx";
import { sessionTopic } from "../domain/stand.ts";
import { tOverview } from "../i18n.ts";
import { remoteHost } from "../../../shared/session/host.ts";

export function SessionRow({
  session,
  hosts,
  onOpen,
  isLast,
  inWindow,
  tileNo,
  deskNo,
  approval,
  onDecided,
  moved,
  onArchive,
  onPin,
  onDone,
  onDelete,
  onDialog,
  hit,
  selection,
  ziehen,
}: {
  /** Ziehen und Loslassen in einer Gruppe, die das erlaubt (Chat-Gruppe der Übersicht). */
  ziehen?: Record<string, unknown>;
  inWindow: boolean;
  tileNo: number | undefined;
  /** EPIC-P128 T128.18: liegt auf einem anderen Bildschirm; Wählen tauscht sie hierher. */
  deskNo?: number | undefined;
  approval: OverviewApproval | null;
  onDecided: (approvalId: string) => void;
  moved: boolean;
  session: OverviewSession;
  hosts: OverviewHost[];
  onOpen: (s: OverviewSession, opts?: { newTile?: boolean; seq?: number; seqAt?: number }) => void;
  hit?: ContentHit;
  isLast: boolean;
  onArchive: (s: OverviewSession) => void;
  onPin: (s: OverviewSession) => void;
  /** ADR-0162: „erledigt“ setzt und hebt nur ein Mensch. */
  onDone: (s: OverviewSession, done: boolean) => void;
  onDelete: (s: OverviewSession) => void;
  /** Der Dialog gehört der Übersicht, nicht der Karte: die wird beim Gruppenwechsel neu eingehängt (BUG-0465). */
  onDialog: (kind: CardDialog["kind"], s: OverviewSession) => void;
  selection?: { checked: boolean; disabled: boolean; toggle: (checked: boolean) => void };
}) {
  const overviewFrame = useOverviewFrame();
  const waiting = session.status === "waiting_approval";
  const glow = session.status === "working" ? "st-working" : waiting ? "st-waiting" : "";
  const seen = overviewFrame.shell.seen;
  const unseen = seen.isUnseen(seen.key(session.hostId ?? "", session.id), session.lastSeq);
  const project = projectName(session.project);
  const question = (approval?.tool?.questions?.length ?? 0) > 0;
  // ADR-0181: Der Hub liefert den Stand mit der Liste. Die Leiste steht, solange etwas offen ist, auch in Pausen, und
  // während der Arbeit bis zum Schluss — sie hing vorher am Zwischenspeicher des Geräts und verschwand mit jedem Ereignis.
  const progress = session.planProgress ?? null;
  const plan = progress && (progress.done < progress.total || session.status === "working") ? progress : null;
  const [actionsOpen, setActionsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuBelow, setMenuBelow] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen && !actionsOpen) return;
    const off = overviewFrame.shell.registerShortcut("overview.menu-close", (e) => {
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
  const quiet = session.status !== "starting" && session.status !== "working" && session.status !== "waiting_approval" && session.status !== "stopping";
  const focus = session.focus?.text ?? session.title;
  const name = focus ?? project;
  // EPIC-P123: ein offener PR ist das Thema der Session; sein Titel ist reiner Text. Der erste Auftrag bleibt lesbar.
  const topic = sessionTopic(session);
  const origin = session.originIntent ? stripChatStyleMarker(session.originIntent) : null;
  const hashes = overviewFrame.hashes;
  const actions: { label: string; run: () => void; danger?: boolean; pressed?: boolean }[] = [
    { label: t("common.repo_graph"), run: () => (location.hash = hashes.graph(session.id, remoteHost(session.hostId))) },
    { label: session.pinned ? t("common.detach") : t("common.pin"), run: () => void onPin(session), pressed: session.pinned === true },
    ...(!session.archived ? [{ label: session.doneAt ? t("common.undo_done") : t("common.mark_done"), run: () => void onDone(session, !session.doneAt) }] : []),
    ...(!session.archived ? [{ label: t("common.handover_progress"), run: () => onDialog("handover", session) }] : []),
    // EPIC-P117 T117.15: „Hier weiterarbeiten…“ nur an einer ruhigen Session — ob sie führt, entscheidet der Hub (ADR-0155 §4).
    ...(!session.archived && quiet ? [{ label: tOverview("overview.continue_here"), run: () => onDialog("lead", session) }] : []),
    { label: session.archived ? t("common.unarchive") : t("common.archive_btn"), run: () => void onArchive(session) },
    { label: t("common.delete"), run: () => onDelete(session), danger: true },
  ];
  return (
    <div
      {...ziehen}
      ref={cardRef}
      class={`card session-card ${glow}${unseen ? " unseen" : ""}${isLast ? " last-active" : ""}${moved ? " mv-wander" : ""}${actionsOpen ? " actions-open" : ""}`}
      aria-current={isLast ? "true" : undefined}
      tabIndex={-1}
      onKeyDown={(e) => {
        // Erst das Menü der Karte: im Sessions-Modal schlösse dasselbe Escape sonst gleich das Blatt (EPIC-P128 T128.3).
        if (e.key === "Escape" && (menuOpen || actionsOpen)) {
          e.preventDefault();
          setMenuOpen(false);
          setActionsOpen(false);
          return;
        }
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
          <strong
            class={`session-title${focus || topic ? "" : " dim"}`}
            title={topic ?? origin ?? undefined}
            data-testid={topic ? "session-topic" : undefined}
          >
            {topic ?? focus ?? (session.adapter === "loop:securesight-factory" ? t("common.factory_observer", { project }) : t("common.no_order", { project }))}
          </strong>
          {session.handoverFrom && (
            <span class="session-handover-mark" aria-label={t("session.handover_badge")} title={t("session.handover_badge")}>
              ↪
            </span>
          )}
          {/* EPIC-P119 T119.4: die Kachel-Nummer steht rechts oben in der Ecke, vor dem Zustand. */}
          {tileNo !== undefined && (
            <span class="card-tile-no" title={t("common.tile_no", { n: tileNo })} data-testid="card-tile-no">
              {tileNo}
            </span>
          )}
          {deskNo !== undefined && (
            <span class="card-tile-no card-desk-no" title={t("common.on_desk", { n: deskNo })} aria-label={t("common.on_desk", { n: deskNo })} data-testid="card-desk-no">
              ⧉{deskNo}
            </span>
          )}
          <StatusDot status={session.status} question={question} unseen={unseen} />
        </div>
        <SideMarks side={session.sideStatus} />
        <StandLine session={session} />
        {topic && focus && focus !== topic && focus !== origin && (
          <div class="dim session-origin" title={focus}>
            {focus}
          </div>
        )}
        {origin && origin !== topic && (topic !== null || origin !== focus) && (
          <div class="dim session-origin" title={origin}>
            {t("session.origin_intent", { text: origin })}
          </div>
        )}
        {inWindow && (
          <div>
            <span class="badge-window" title={t("common.bring_front")}>
              {t("common.own_window")}
            </span>
          </div>
        )}
        <div class="session-where dim">
          {session.hostId ? `${hostLabel(hosts ?? [], session.hostId, t("common.this_machine"))} · ` : ""}
          <span data-testid="session-project">{project}</span> · {session.adapter} · {session.model ?? t("common.default_model")}
          {session.costUsd > 0 ? ` · ${metricView(session, "cost", formatUsd, true).text}` : ""}
        </div>
        {hit ? (
          <div class="session-hit">
            <span class="session-hit-chip">{tOverview(hit.count === 1 ? "overview.content_chip_one" : "overview.content_chip", { n: hit.count })}</span>
          </div>
        ) : null}
        <div class="session-activity">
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
            {plan.current && <span class="card-plan-now dim">{plan.current}</span>}
          </div>
        )}
      </button>
      {selection && (
        <label class="archive-selection">
          <input type="checkbox" checked={selection.checked} disabled={selection.disabled} onChange={(e) => selection.toggle(e.currentTarget.checked)} />
          <span aria-hidden="true">{t("common.select")}</span>
          <span class="sr-only">
            {name} {t("common.select_lower")}
          </span>
        </label>
      )}
      {approval && decidableOnCard(approval) && overviewFrame.shell.renderCardDecision({ req: approval, onDecided: () => onDecided(approval.id) })}
      <div class="session-card-actions">
        {overviewFrame.renderVcsRail({ session, name })}
        <div class="session-card-actions-end">
          <button
            class="link-btn graph-open row-action"
            type="button"
            aria-label={t("common.open_repo_graph", { name })}
            title={t("common.repo_graph")}
            onClick={() => (location.hash = hashes.graph(session.id, remoteHost(session.hostId)))}
          >
            <TabIcon name="graph" />
          </button>
          <button class="link-btn row-action" type="button" aria-pressed={session.pinned === true} onClick={() => void onPin(session)}>
            {session.pinned ? t("common.detach") : t("common.pin")}
          </button>
          <button class="link-btn row-action" type="button" onClick={() => void onArchive(session)}>
            {session.archived ? t("common.unarchive") : t("common.archive_btn")}
          </button>
          <button class="link-btn danger row-action" type="button" onClick={() => onDelete(session)}>
            {t("common.delete")}
          </button>
          <span class="row-menu-wrap">
              <button class="link-btn row-menu-btn" type="button" aria-label={t("common.actions_for", { name })} title={t("common.actions")} aria-haspopup="menu" aria-expanded={menuOpen} onClick={(e) => {
                if (!menuOpen) setMenuBelow(cardMenuOpensBelow(e.currentTarget));
                setMenuOpen((on) => !on);
              }}>
              <TabIcon name="mehr" />
            </button>
            {menuOpen && (
              <div class={`row-menu${menuBelow ? " below" : ""}`} role="menu" aria-label={t("common.actions_for", { name })}>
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
    </div>
  );
}
