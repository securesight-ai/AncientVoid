import { stampLabel } from "../../../shared/i18n/day-label.ts";
import { memo } from "preact/compat";
import { useSessionApi } from "../application/use-session-api.ts";
import { useFullEvent } from "../application/event-blobs.ts";
import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import { eventDetail, visibleEventText } from "../domain/event-text.ts";
import { foldedPreview } from "../domain/message-fold.ts";
import { isEmptyThinking, toolIdOf } from "../domain/event-filter.ts";
import { Markdown, type FileLinkContext } from "../../../shared/ui/index.ts";
import type { SessionAttachmentRef } from "../application/frame.ts";
import { toolImageHits, type SessionRef } from "../domain/tool-image.ts";
import { EventDetail } from "./EventDetail.tsx";
import { AccessNotice, accessNoticeOf } from "./AccessNotice.tsx";
import { AccessProposalRow, accessProposalOf, accessRepeatOf } from "./AccessProposalCard.tsx";
import { CopyButton } from "./CopyButton.tsx";
import { ShellCommandCard, ShellResultCard } from "./ShellCommandCards.tsx";
import { ToolImageScan, ToolImageView } from "./ToolImages.tsx";
import { tSession } from "../i18n.ts";
import { useSecondOpinionLinks } from "../application/use-second-opinion.ts";
import { secondOpinionAtMessage } from "../domain/second-opinion-dto.ts";
import { SecondOpinionAction } from "./SecondOpinionAction.tsx";
import { SecondOpinionCard } from "./SecondOpinionCard.tsx";
import { useSessionFrame } from "../application/frame-context.ts";


function toolAnchor(toolId: string, side: "use" | "result"): string {
  return `tool-${side}-${toolId}`;
}

function onCardClick(ev: { target: EventTarget | null }, toggle: () => void) {
  const target = ev.target as HTMLElement | null;
  if (target?.closest("button, a")) return;
  toggle();
}

function EventRowView({
  event: rowEvent,
  inspectTurn,
  fold,
  inspecting,
  expanded,
  onToggleExpand,
  toolResult,
  onJump,
  sessionRef,
  showActor = false,
  fileLinks,
  hostId,
  turnModel,
  turnModelUnconfirmed = false,
}: {
  event: NormalizedEvent;
  /** Nachricht falten (Chat): Vorschau statt Text, solange nicht aufgeklappt. Ohne Angabe steht alles da (Verlauf).
   *  `held`: die Nummer des Sprungs, dessen Fundstelle sie offen verlangt — sonst `null`. */
  fold?: { latest: boolean; open: boolean; held: number | null; toggle: () => void } | undefined;
  inspecting?: boolean;
  inspectTurn?: (() => void) | undefined;
  expanded: boolean;
  onToggleExpand: () => void;
  /** Only set for tool_use rows — the matching tool_result, if it has
   * arrived yet (undefined -> still running). */
  toolResult: NormalizedEvent | undefined;
  onJump: (anchor: string) => void;
  /** Eigene Sitzung — nötig, um ein gelesenes Bild über die Rohroute zu zeigen. */
  sessionRef: SessionRef | undefined;
  /** BUG-0281: Gerätelabel nur zeigen, wenn mehrere verschiedene Akteure auftreten. */
  showActor?: boolean;
  /** EPIC-P92: Datei-Links der eigenen Session klickbar machen (relativer Pfad, Datei-Route). */
  fileLinks?: FileLinkContext;
  /** EPIC-P92: Sitzung auf einem fremden Host — Anhänge der Nachricht lädt der Betrachter über die Fleet-Strecke. */
  hostId?: string | null;
  /** EPIC-P117 (ADR-0155 §2): der eigene Prompt lief auf diesem Modell — vom Echo des Hubs gemeldet. */
  turnModel?: string | undefined;
  /** EPIC-P117: die Wahl war getroffen, aber das Echo des Hubs fehlt — sie gilt als nicht angewendet. */
  turnModelUnconfirmed?: boolean;
}) {
  const sessionFrame = useSessionFrame();
  const { event, state: fullText } = useFullEvent(rowEvent, useSessionApi());
  const time = stampLabel(event.ts);
  const blobNote = event.blobRef ? " ⛁" : "";
  const toolId = toolIdOf(event);
  const visible = visibleEventText(event);
  const secondOpinions = useSecondOpinionLinks(sessionRef?.id);

  if (isEmptyThinking(event)) {
    // BUG-0046: the provider withheld the text — one quiet line, nothing to expand or copy.
    return (
      <div class="event thinking" data-testid="withheld" data-seq={event.seq}>
        <div class="meta">
          <span>#{event.seq} {tSession("session.dot_thinking")}</span>
          <span>{time}</span>
        </div>
        <div class="summary">{tSession("session.provider_no_thinking_text")}</div>
      </div>
    );
  }

  if (event.type === "thinking") {
    // T1.7: dimmed/italic (app/styles/ .event.thinking), collapsible —
    // collapsed shows only the (already <=200 char) summary; expanded
    // shows the adapter's full reasoning text, when it sent one.
    return (
      <div class={`event thinking${expanded ? " expanded" : ""}`} data-seq={event.seq} onClick={(ev) => onCardClick(ev, onToggleExpand)}>
        <div class="meta">
          <span>
            {expanded ? "▾" : "▸"} #{event.seq} {tSession("session.dot_thinking")}
            {blobNote}
          </span>
          <span>{time}</span>
        </div>
        <div class="summary">{event.summary}</div>
        <CopyButton text={copyText(event)} />
        {expanded && <EventDetail event={rowEvent} />}
      </div>
    );
  }

  // EPIC-P126 (ADR-0168): der Befehl eines Menschen und sein Ergebnis — Karten, keine Werkzeugzeilen.
  if (event.type === "tool_use" && event.payload.kind === "shell.run")
    return <ShellCommandCard event={rowEvent} result={toolResult} sessionId={sessionRef?.id} />;
  if (event.type === "tool_result" && event.payload.kind === "shell.result")
    return <ShellResultCard event={rowEvent} />;

  if (event.type === "tool_use" && toolId) {
    const state: "running" | "ok" | "error" = !toolResult ? "running" : toolResult.payload.isError ? "error" : "ok";
    return (
      <div id={toolAnchor(toolId, "use")} class={`event tool_use${expanded ? " expanded" : ""}`} data-seq={event.seq} onClick={(ev) => onCardClick(ev, onToggleExpand)}>
        <div class="meta">
          <span>
            #{event.seq} {tSession("session.dot_tool_use")}
            {blobNote}
          </span>
          <span>{time}</span>
        </div>
        <div class="row">
          <span class={`tool-status ${state}`}>{state}</span>
          {toolResult && (
            <button class="link-btn" onClick={() => onJump(toolAnchor(toolId, "result"))}>
              {tSession("session.to_result_down")}
            </button>
          )}
        </div>
        <div class="summary">{event.summary}</div>
        {(() => {
          const treffer = toolImageHits(event, toolResult, sessionRef);
          if (treffer.direkt.length === 0 && treffer.vorschlaege.length === 0) return null;
          return (
            <>
              {treffer.direkt.map((bild) => (
                <ToolImageView key={bild.path} image={bild} />
              ))}
              <ToolImageScan bilder={treffer.vorschlaege} nichtGezeigt={treffer.nichtGezeigt} />
            </>
          );
        })()}
        <CopyButton text={copyText(event)} />
        {expanded && <EventDetail event={rowEvent} />}
      </div>
    );
  }

  if (event.type === "tool_result" && toolId) {
    return (
      <div
        id={toolAnchor(toolId, "result")}
        class={`event tool_result${expanded ? " expanded" : ""}`}
        data-seq={event.seq}
        onClick={(ev) => onCardClick(ev, onToggleExpand)}
      >
        <div class="meta">
          <span>
            #{event.seq} {tSession("session.dot_tool_result")}
            {blobNote}
          </span>
          <span>{time}</span>
        </div>
        <div class="row">
          <button class="link-btn" onClick={() => onJump(toolAnchor(toolId, "use"))}>
            {tSession("session.up_to_call")}
          </button>
        </div>
        <div class="summary">{event.summary}</div>
        <CopyButton text={copyText(event)} />
        {expanded && <EventDetail event={rowEvent} />}
      </div>
    );
  }

  // AC-P1.5-12: whatever skill/agent a session was started with must be
  // traceable in the tail — session-manager.ts stashes it on the
  // session.created system event's payload.args (T1.5-10).
  if (event.type === "system" && (event.payload as { kind?: unknown }).kind === "session.created") {
    const args = (event.payload as { args?: { skill?: string; agent?: string } | null }).args;
    const skillNote = args?.skill ? `Skill: ${args.skill}` : args?.agent ? `Agent: ${args.agent}` : null;
    return (
      <div class={`event system${expanded ? " expanded" : ""}`} data-seq={event.seq} onClick={(ev) => onCardClick(ev, onToggleExpand)}>
        <div class="meta">
          <span>
            #{event.seq} · {event.type}
            {blobNote}
          </span>
          <span>{time}</span>
        </div>
        <div class="summary">
          {event.summary}
          {skillNote && <span class="badge waiting"> {tSession("session.started_with")} {skillNote}</span>}
        </div>
        {expanded && <EventDetail event={rowEvent} />}
      </div>
    );
  }

  const access = accessNoticeOf(event);
  if (access) return <AccessNotice event={event} notice={access} time={time} project={sessionRef?.project} />;
  // EPIC-P124 T124.5: die Karte eines Zugangsvorschlags oder der Hinweis darauf.
  if (accessProposalOf(event) || accessRepeatOf(event)) return <AccessProposalRow event={event} time={time} />;

  // The hub's own record of what the user typed (session.prompt).
  const prompt = event.type === "user" && (event.payload as { kind?: unknown }).kind === "session.prompt";
  const device = prompt ? (event.payload as { actor?: unknown }).actor : null;
  // ADR-0015: a provider failure, in words, with what to do next.
  const payloadKind = (event.payload as { kind?: unknown }).kind;
  const providerError = payloadKind === "provider.error" || payloadKind === "cursor.usage_limit";
  const errorDetail = providerError
    ? ((event.payload as { detail?: unknown }).detail ?? (event.payload as { hint?: unknown }).hint ?? (event.payload as { line?: unknown }).line)
    : null;
  // Nutzerwunsch 2026-12-03: Was schon vollständig dasteht (die Antwort, die eigene Nachricht), klappt nicht
  // noch einmal ungerendert auf — der Klick bleibt den Zeilen, deren Detail mehr zeigt als der Vorschau-Text.
  // Lange Nachrichten falten im Chat; eine Frage an den Nutzer nie (`foldedPreview` entscheidet am vollen Text).
  const message = event.type === "assistant" || event.type === "user";
  const preview = fold && message ? foldedPreview(visible, event.type === "user" ? "user" : "agent", fold.latest) : null;
  const folded = preview !== null && !fold!.open;
  const klappbar = !folded && !inspectTurn && eventDetail(event) !== visible;
  const onCard = folded ? fold!.toggle : (inspectTurn ?? (klappbar ? onToggleExpand : undefined));
  const klapp = klappbar ? (expanded ? " expanded" : "") : " no-detail";
  return (
    <div class={`event ${event.type}${prompt ? " own" : ""}${providerError ? " provider-error" : ""}${klapp}${folded ? " folded" : ""}`} data-folded={folded ? "true" : undefined} data-seq={event.seq} onClick={onCard ? (ev) => onCardClick(ev, onCard) : undefined}>
      <div class="meta">
        <span title={prompt && typeof device === "string" && device ? device : undefined}>
          {prompt ? tSession("session.you_suffix", { "suffix": showActor && typeof device === "string" && device ? ` · ${device}` : "" }) : `#${event.seq} · ${event.type}`}
          {blobNote}
        </span>
        <span>{time}</span>
      </div>
      {turnModel && (
        <span class="badge waiting" data-testid="turn-model">
          {tSession("session.turn_model_with", { model: turnModel })}
        </span>
      )}
      {turnModelUnconfirmed && (
        <div class="reply-error" role="alert">
          {tSession("session.turn_model_unconfirmed")}
        </div>
      )}
      {folded ? <div class="summary folded-preview">{preview}</div> : event.type === "assistant" ? (
        <Markdown
          class="summary prose"
          text={visible}
          fileLinks={fileLinks}
          // EPIC-P126 (ADR-0168): „Übernehmen“ legt den Befehl mit „!“ ins Antwortfeld — gesendet wird erst von der Person.
          takeCommand={{ label: tSession("session.take_command"), take: (command) => sessionFrame.shell.setField("reply", `! ${command}`) }}
        />
      ) : (
        <div class="summary prose">{visible}</div>
      )}
      {preview !== null && (
        <button type="button" class="link-btn message-fold" aria-expanded={!folded} onClick={fold!.toggle}>
          {tSession(folded ? "session.message_unfold" : "session.message_fold")}
        </button>
      )}
      {inspectTurn && <button type="button" class="link-btn" aria-expanded={inspecting} onClick={inspectTurn}>{tSession(inspecting ? "session.collapse_turn" : "session.expand_turn")}</button>}
      {fullText !== "ok" && (
        <div class={`dim full-text-note${fullText === "failed" ? " failed" : ""}`}>
          {fullText === "loading" ? tSession("session.long_text_loading") : tSession("session.text_truncated")}
        </div>
      )}
      {prompt && Array.isArray((event.payload as { attachments?: unknown }).attachments) &&
        sessionFrame.attachments.renderChips({ refs: (event.payload as { attachments: SessionAttachmentRef[] }).attachments, hostId })}
      {typeof errorDetail === "string" && <div class="dim">{errorDetail}</div>}
      {(event.type === "assistant" || prompt) && <CopyButton text={visibleEventText(event)} />}
      {/* EPIC-P75: Antworten am Lauf-Ende sind hörbar — voller sichtbarer Text, am Cap sichtbar gekürzt. */}
      {event.type === "assistant" && <sessionFrame.SpeakButton text={visible} />}
      {/* EPIC-P117 T117.12: Zweitmeinung an dieser Antwort — die Taste und die Karten ihrer Aufträge. */}
      {event.type === "assistant" && sessionRef && <SecondOpinionAction sessionId={sessionRef.id} kind="message" subject={{ seq: event.seq }} />}
      {event.type === "assistant" &&
        sessionRef &&
        secondOpinionAtMessage(secondOpinions, event.seq, event.endSeq).map((link) => <SecondOpinionCard key={link.requestId} sessionId={sessionRef.id} requestId={link.requestId} />)}
      {klappbar && expanded && <EventDetail event={rowEvent} />}
    </div>
  );
}

/** What a row's copy button copies: the full payload text — tool inputs
 * as formatted JSON, results as their content, else the visible text. */
function copyText(event: NormalizedEvent): string {
  if (event.type === "tool_use") return JSON.stringify((event.payload as { input?: unknown }).input ?? null, null, 2);
  if (event.type === "tool_result") {
    const content = (event.payload as { content?: unknown }).content;
    if (typeof content === "string" && content.length > 0) return content;
  }
  const text = (event.payload as { text?: unknown }).text;
  return typeof text === "string" && text.length > 0 ? text : visibleEventText(event);
}

/** EPIC-P18 T18.6 (K2 with four tiles): a row renders again only when what
 * it shows changed. Every WS batch re-rendered up to 500 rows per tile —
 * p95 880 ms with four tiles at 30 ev/s. The callbacks are left out on
 * purpose: they are recreated each render but do the same for this row —
 * except that a fold's click closes over `held`, so that one is compared. */
export const EventRow = memo(
  EventRowView,
  (a, b) => a.fold?.held === b.fold?.held && a.fold?.open === b.fold?.open && a.fold?.latest === b.fold?.latest && (a.fold === undefined) === (b.fold === undefined) && a.inspecting === b.inspecting && a.inspectTurn === b.inspectTurn && a.event === b.event && a.expanded === b.expanded && a.toolResult === b.toolResult && a.sessionRef === b.sessionRef && a.showActor === b.showActor && a.turnModel === b.turnModel && a.turnModelUnconfirmed === b.turnModelUnconfirmed,
);
