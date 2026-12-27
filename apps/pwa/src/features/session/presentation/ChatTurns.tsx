import type { NormalizedEvent } from "../../../shared/session/ws.ts";
import { toolIdOf } from "../domain/event-filter.ts";
import { Fragment, type ComponentChildren } from "preact";
import { useMemo, useState } from "preact/hooks";
import { EventRow } from "./EventRow.tsx";
import { WorkBlock } from "./WorkBlock.tsx";
import { showActorSuffix } from "../domain/actor-display.ts";
import type { ChatLevel } from "../domain/chat-level.ts";
import { itemFirstSeq, itemLastSeq, placeOf } from "../domain/chat-place.ts";
import { itemTs, type ChatItem, type Work } from "../domain/turns.ts";
import { dayLabel, needsDaySeparator } from "../../../shared/i18n/day-label.ts";
import type { SessionRef } from "../domain/tool-image.ts";
import { ArtifactCards } from "./Artifacts.tsx";
import { fileHash } from "../domain/session-link.ts";
import type { FileLinkContext } from "../../../shared/ui/index.ts";
import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


/**
 * EPIC-P43 T43.4: der Chat in Zügen (turns.ts), in zwei Stufen (chat-level.ts). „Überblick“: eine
 * Zeile je Arbeit, Nachrichten als Vorschau. „Details“: laufende Arbeit steht offen, der laufende
 * Schritt schimmert, am Zugende faltet sie sich; die jüngste Nachricht steht offen. Antippen klappt
 * auf, ein Schritt zeigt Ein- und Ausgabe (Blob-Nachladen wie im Verlauf, K5).
 *
 * Auf/zu ist Gerätezustand (K7): sessionStorage je Session; ohne eigene Wahl entscheidet die Stufe.
 */
export function ChatTurns({
  sessionId,
  items,
  level,
  stream,
  reveal,
  expanded,
  onToggleExpand,
  onJump,
  firstNewSeq,
  onOpenVerlauf,
  after,
  sessionRef,
  hostId,
  onOpenFile,
  results,
}: {
  sessionId: string;
  /** EPIC-P126: Ergebnisse je Lauf-Id — die Karte eines getippten Befehls zeigt damit ihren Zustand. */
  results: ReadonlyMap<string, NormalizedEvent>;
  level: Exclude<ChatLevel, "all">;
  /** Was der Live-Strom gerade überträgt — im Überblick steht davon nur, dass es geschieht. */
  stream: "thinking" | "answering" | null;
  /** Fundstelle, die zu sehen sein muss (Suche, Benachrichtigung). */
  reveal: { seq: number; tick: number } | null;
  items: ChatItem[];
  expanded: ReadonlySet<number>;
  onToggleExpand: (seq: number) => void;
  onJump: (anchor: string) => void;
  /** Erstes ungesehenes Ereignis (T8.6) — die Trennlinie steht vor dem Zug, der es enthält. */
  firstNewSeq: number | null;
  onOpenVerlauf: () => void;
  /** Was unter einem Eintrag steht (z. B. die Token-Rechnung eines Zugs, ADR-0032). */
  after: (item: ChatItem, next: ChatItem | undefined) => ComponentChildren;
  /** Eigene Sitzung (Id + Projektwurzel) — für die Bildvorschau gelesener Bilder. */
  sessionRef?: SessionRef | undefined;
  /** EPIC-P92: Sitzung auf einem fremden Host — Bytes der Karten kommen über die Fleet-Strecke. */
  hostId?: string | null;
  /** EPIC-P92: Ergebnis im Datei-Tab öffnen (ohne Pfad: nur den Tab — „+N weitere"). */
  onOpenFile?: (path?: string) => void;
}) {
  const sessionFrame = useSessionFrame();
  const [choices, setChoices] = useState(() => sessionFrame.device.readTurnFolds(sessionId));
  const toggle = (key: string, open: boolean) => {
    setChoices((prev) => {
      const next = { ...prev, [key]: open };
      sessionFrame.device.writeTurnFolds(sessionId, next);
      return next;
    });
  };
  // Eine Fundstelle öffnet ihre Arbeit und ihre Nachricht, bis der Leser sie selbst zuklappt.
  const [closedReveal, setClosedReveal] = useState<number | null>(null);
  const revealed = reveal !== null && reveal.tick !== closedReveal ? reveal : null;
  const place = useMemo(() => (revealed ? placeOf(items, revealed.seq) : null), [items, revealed]);
  const [detail, setDetail] = useState<{ selected: number | null; latest: number | null } | null>(null);
  const [inspected, setInspected] = useState<number | null>(null);
  let latestRun: number | null = null;
  let latestMessage: number | null = null;
  let latestAnswer: number | null = null;
  let prompt: number | null = null;
  let latestWork: Work | null = null;
  for (const item of items) {
    if (item.kind === "event" && item.event.type === "user") {
      prompt = item.event.seq;
      latestWork = null;
      latestRun = null;
    }
    if (item.kind === "event" && (item.event.type === "user" || item.event.type === "assistant")) latestMessage = item.event.seq;
    if (item.kind === "event" && item.event.type === "assistant") latestAnswer = item.event.seq;
    if (item.kind === "work") {
      latestWork = item;
      for (const entry of item.entries) {
        if (entry.kind === "step" && entry.step.kind === "run") latestRun = entry.step.key;
      }
    }
  }
  // Je Stufe eine eigene Wahl: in „Details“ geöffnete Arbeit bleibt im Überblick eine Zeile.
  const workKey = (work: Work) => (level === "overview" ? `overview-${work.key}` : work.key);
  const inspecting = inspected !== null && inspected === prompt;
  const selected = detail?.latest === latestRun ? detail.selected : latestWork?.running ? latestRun : null;
  const toggleStep = (seq: number) => setDetail({ selected: selected === seq ? null : seq, latest: latestRun });
  const inspectTurn = () => {
    setInspected(inspecting ? null : prompt);
    if (latestWork) {
      toggle(workKey(latestWork), !inspecting);
      setDetail({ selected: inspecting ? null : latestRun, latest: latestRun });
    }
  };
  /** Eigene Wahl vor Vorgabe. Im Überblick ist jede Nachricht zu, in „Details“ stehen die jüngste und die jüngste Antwort offen. */
  const foldOf = (seq: number) => {
    // Welche Fundstelle die Nachricht offen hält, gehört zum Vergleich der Zeile (EventRow): sonst zeichnet sie
    // nicht neu, ihr Klick hängt an einem alten Zustand und „einklappen“ bleibt ohne Wirkung.
    const held = revealed !== null && place?.anchor === seq ? revealed.tick : null;
    const open = held !== null || (choices[`message-${seq}`] ?? (level === "details" && (seq === latestMessage || seq === latestAnswer)));
    return {
      latest: seq === latestAnswer,
      open,
      held,
      toggle: () => {
        if (held !== null) setClosedReveal(held);
        toggle(`message-${seq}`, !open);
      },
    };
  };
  const dividerAt = firstNewSeq === null ? -1 : items.findIndex((item) => itemLastSeq(item) >= firstNewSeq);
  // EPIC-P92: relative Datei-Links in Antworten führen in den Datei-Tab der eigenen Session.
  // BUG-0443: dieselbe Grenze für Bilder — nur was der Hub für diese Session ausliefert, wird geladen.
  const fileLinks: FileLinkContext | undefined = onOpenFile
    ? {
        sessionId,
        hrefFor: (path) => fileHash(sessionId, path, hostId ?? undefined),
        onOpen: (path) => onOpenFile?.(path),
        imageSrc: (path) => sessionFrame.sessionApiFor(hostId).toolImageBlobUrl(`session=${encodeURIComponent(sessionId)}`, path),
        anhangSrc: (id) => sessionFrame.sessionApiFor(hostId).attachmentUrl(id),
      }
    : undefined;
  // BUG-0281: Der Kurzlabel erscheint nur, wenn mehrere verschiedene Akteure im Spiel sind.
  const multiActor = showActorSuffix(
    items.flatMap((item) => (item.kind === "event" ? [(item.event.payload as { actor?: string }).actor] : [])),
  );
  /** Zeit des vorherigen Eintrags mit Zeitstempel (Sammelzeilen haben keine eigene). */
  const vorigeZeit = (i: number): string | null => {
    for (let j = i - 1; j >= 0; j--) {
      const zeit = itemTs(items[j]!);
      if (zeit) return zeit;
    }
    return null;
  };
  return (
    <>
      {items.map((item, i) => (
        <Fragment key={item.kind === "event" ? item.event.seq : item.key}>
          {itemTs(item) && needsDaySeparator(vorigeZeit(i), itemTs(item)!) && (
            <div class="day-sep" data-testid="day-sep">
              <span>{dayLabel(itemTs(item)!)}</span>
            </div>
          )}
          {i === dividerAt && (
            <div class="new-divider" id="seit-letztem-besuch">
              {tSession("session.new_since_last_visit_cap")}
            </div>
          )}
          {item.kind === "event" ? (
            <EventRow fold={foldOf(item.event.seq)} inspectTurn={level === "details" && item.event.seq === latestMessage && prompt !== null ? inspectTurn : undefined}
              inspecting={inspecting && item.event.seq === latestMessage}
              event={item.event} expanded={expanded.has(item.event.seq) || (inspecting && item.event.seq >= inspected && item.event.type === "thinking")} onToggleExpand={() => onToggleExpand(item.event.seq)} toolResult={item.event.type === "tool_use" ? results.get(toolIdOf(item.event) ?? "") : undefined} onJump={onJump} sessionRef={sessionRef} showActor={multiActor} fileLinks={fileLinks} hostId={hostId ?? null} turnModel={item.turnModel?.state === "applied" ? item.turnModel.model : undefined} turnModelUnconfirmed={item.turnModel?.state === "unconfirmed"} />
          ) : item.kind === "artifacts" ? (
            <ArtifactCards item={item} sessionId={sessionId} hostId={hostId} onOpenFile={onOpenFile} />
          ) : item.kind === "question" ? (
            <AgentQuestion item={item} />
          ) : item.kind === "kontext" ? (
            <div class="turn-kontext" data-seq={item.seq}>
              <span>{item.text}</span>
            </div>
          ) : item.kind === "unknown" ? (
            <div class="turn-unknown" data-seq={item.firstSeq}>
              <span>
                {item.count} {item.count === 1 ? tSession("session.unknown_event") : tSession("session.unknown_events")}
              </span>
              <button type="button" class="link-btn" onClick={onOpenVerlauf}>
                {tSession("session.view_in_history")}
              </button>
            </div>
          ) : (
            <WorkBlock selected={selected} toggleStep={toggleStep} work={item} level={level} stream={i === items.length - 1 || item.running ? stream : null} sessionRef={sessionRef}
              inspect={inspecting && itemFirstSeq(item) >= inspected}
              revealed={place?.work === item.key ? place.anchor : null}
              open={place?.work === item.key || (inspecting && itemFirstSeq(item) >= inspected) || (choices[workKey(item)] ?? (level === "details" && item.running))}
              onToggle={(open) => {
                if (!open && inspecting && itemFirstSeq(item) >= inspected) setInspected(null);
                if (!open && place?.work === item.key) setClosedReveal(reveal!.tick);
                toggle(workKey(item), open);
              }} />
          )}
          {after(item, items[i + 1])}
        </Fragment>
      ))}
    </>
  );
}

/** Rückfrage des Agenten: steht im Überblick immer ganz da — mit der Antwort, sobald es sie gibt. */
function AgentQuestion({ item }: { item: Extract<ChatItem, { kind: "question" }> }) {
  return (
    <div class="event agent-question" data-testid="agent-question" data-seq={item.seq}>
      <div class="meta"><span>{tSession("session.agent_asks")}</span></div>
      {item.texts.map((text, i) => <div key={i} class="summary prose">{text}</div>)}
      {item.answer && <div class="dim">{item.answer}</div>}
    </div>
  );
}
