import { useContext } from "preact/hooks";
import type { NormalizedEvent } from "../../../shared/session/ws.ts";
import { tSession } from "../i18n.ts";
import { SessionTailModelContext } from "../application/session-tail-model.ts";
import { useSessionFrame } from "../application/frame-context.ts";
import { useAccessProposalReject } from "../application/use-access-proposal.ts";

/** EPIC-P124 T124.5: die Kartendaten eines `access.proposal`-Ereignisses — alle Felder sind Text aus unvertrauter Quelle (PRD §8.5). */
export interface AccessProposal {
  proposalId: string;
  name: string;
  target: string;
  paths: string[];
  header: string;
  template: string;
  reason: string;
}

export function accessProposalOf(event: NormalizedEvent): AccessProposal | null {
  if (event.type !== "system") return null;
  const { kind, proposalId, name, target, paths, header, template, reason } = event.payload as Record<string, unknown>;
  if (kind !== "access.proposal") return null;
  if (
    typeof proposalId !== "string" || proposalId === "" ||
    typeof name !== "string" ||
    typeof target !== "string" ||
    !Array.isArray(paths) || !paths.every((p) => typeof p === "string") ||
    typeof header !== "string" ||
    typeof template !== "string" ||
    typeof reason !== "string"
  ) {
    return null;
  }
  return { proposalId, name, target, paths: paths as string[], header, template, reason };
}

/** `access.proposal.open` (AC-P124-9): es gibt die Karte schon — die Meldung trägt nur ihre Kennung. Ohne sie bleibt sie die allgemeine Systemzeile. */
export function accessRepeatOf(event: NormalizedEvent): { proposalId: string } | null {
  if (event.type !== "system") return null;
  const { kind, proposalId } = event.payload as Record<string, unknown>;
  return kind === "access.proposal.open" && typeof proposalId === "string" && proposalId !== "" ? { proposalId } : null;
}

/** `access.proposal.result` für denselben Vorschlag: das Ereignis, das die Karte beendet. */
export function endsProposal(event: NormalizedEvent, proposalId: string): boolean {
  if (event.type !== "system") return false;
  const payload = event.payload as { kind?: unknown; proposalId?: unknown };
  return payload.kind === "access.proposal.result" && payload.proposalId === proposalId;
}

/** EPIC-P124 T124.5: die Chat-Zeile eines Vorschlags — die Karte oder der Hinweis darauf; ein späteres Ergebnis derselben Kennung beendet beides. */
export function AccessProposalRow({ event, time }: { event: NormalizedEvent; time: string }) {
  // Das geladene Fenster der Sitzung: ein späteres `access.proposal.result` beendet die Karte.
  const loadedEvents = useContext(SessionTailModelContext)?.events as readonly NormalizedEvent[] | undefined;
  const card = accessProposalOf(event);
  const repeat = card ? null : accessRepeatOf(event);
  if (!card && !repeat) return null;
  const decided = loadedEvents?.some((other) => other.seq > event.seq && endsProposal(other, (card ?? repeat)!.proposalId)) === true;
  if (card) return decided ? null : <AccessProposalCard event={event} card={card} time={time} />;
  return <AccessProposalRepeat event={event} repeat={repeat!} decided={decided} time={time} />;
}

/** EPIC-P124 T124.5: die Karte eines Zugangsvorschlags im Chat. Name, Ziel und Grund sind unvertrauter Text — nur Text, nie Markup. */
export function AccessProposalCard({ event, card, time }: { event: NormalizedEvent; card: AccessProposal; time: string }) {
  const sessionFrame = useSessionFrame();
  const port = sessionFrame.accessProposals;
  const { askAgain, pending, decided, tap: reject } = useAccessProposalReject(port, card.proposalId);

  return (
    <div class="event system access-proposal-card" data-seq={event.seq} data-testid="access-proposal-card">
      <div class="meta">
        <span>#{event.seq} · {event.type}</span>
        <span>{time}</span>
      </div>
      <strong class="access-title">{tSession("session.access_proposal_title")}</strong>
      <div class="summary prose">{tSession("session.access_proposal_lead", { name: card.name })}</div>
      <dl class="access-proposal-rows">
        <dt>{tSession("session.access_proposal_target")}</dt>
        <dd>
          <code class="access-path">{card.target}</code>
        </dd>
        <dt>{tSession("session.access_proposal_paths")}</dt>
        <dd>
          <code class="access-path">
            {card.paths.map((path) => (
              <div>{path}</div>
            ))}
          </code>
        </dd>
        <dt>{tSession("session.access_proposal_header")}</dt>
        <dd>
          <code class="access-path">{card.header}: {card.template}</code>
        </dd>
        <dt>{tSession("session.access_proposal_reason")}</dt>
        <dd>
          <code class="access-path">{card.reason}</code>
        </dd>
      </dl>
      {!port && <div class="dim">{tSession("session.access_proposal_no_port")}</div>}
      {port && (
        <div class="row">
          <button type="button" class="btn primary" disabled={pending} onClick={() => port.open(card.proposalId)}>
            {tSession("session.access_proposal_title")}
          </button>
          <button type="button" class="btn" disabled={pending} data-confirm={askAgain ? "true" : undefined} aria-pressed={askAgain} onClick={() => void reject()}>
            {tSession(askAgain ? "session.access_proposal_reject_confirm" : "session.access_proposal_reject")}
          </button>
        </div>
      )}
      {decided && <div class="dim">{tSession("session.access_proposal_decided")}</div>}
    </div>
  );
}

/**
 * EPIC-P124 T124.5: der Hinweis, dass es die Karte schon gibt — eine Zeile mit dem Weg zur selben Karte. Nach dem
 * Ergebnis bleibt sie als Geschichte stehen, ohne Knopf.
 */
function AccessProposalRepeat({ event, repeat, decided, time }: { event: NormalizedEvent; repeat: { proposalId: string }; decided: boolean; time: string }) {
  const port = useSessionFrame().accessProposals;
  return (
    <div class="event system access-proposal-repeat" data-seq={event.seq} data-testid="access-proposal-repeat">
      <div class="meta">
        <span>#{event.seq} · {event.type}</span>
        <span>{time}</span>
      </div>
      <div class="summary prose">{event.summary}</div>
      {port && !decided && (
        <div class="row">
          <button type="button" class="btn primary" onClick={() => port.open(repeat.proposalId)}>
            {tSession("session.access_proposal_title")}
          </button>
        </div>
      )}
    </div>
  );
}
