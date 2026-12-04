import { t } from "../../shared/i18n/index.ts";
import { Fragment, type ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { NormalizedEvent } from "../../shared/ws.ts";
import { EventDetail, EventRow, ToolImageView, ToolImageScan } from "./EventRow.tsx";
import { showActorSuffix } from "./domain/actor-display.ts";
import { currentStep, itemTs, stepsOf, workSummary, type ChatItem, type Step, type Work } from "./domain/turns.ts";
import { dayLabel, needsDaySeparator } from "../../shared/i18n/day-label.ts";
import { toolImageHits, type SessionRef } from "./domain/tool-image.ts";
import { ArtifactCards } from "./Artifacts.tsx";
import { fileHash } from "../../app/route.ts";
import type { FileLinkContext } from "../../shared/Markdown.tsx";

/**
 * EPIC-P43 T43.4: der Chat in Zügen (turns.ts). Laufende Arbeit steht offen, der laufende Schritt
 * schimmert; am Zugende faltet sie sich zu einer Zeile. Antippen klappt die Schritte auf, ein Schritt
 * zeigt Ein- und Ausgabe (Blob-Nachladen wie im Verlauf, K5).
 *
 * Auf/zu ist Gerätezustand (K7): sessionStorage je Session; ohne eigene Wahl entscheidet „läuft“.
 */
const FOLD_KEY = (sessionId: string) => `ancientvoid.turns.${sessionId}`;

function loadChoices(sessionId: string): Record<string, boolean> {
  try {
    return JSON.parse(sessionStorage.getItem(FOLD_KEY(sessionId)) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

export function itemFirstSeq(item: ChatItem): number {
  if (item.kind === "event") return item.event.seq;
  if (item.kind === "unknown") return item.firstSeq;
  if (item.kind === "artifacts") return item.seq;
  if (item.kind === "kontext") return item.seq;
  const first = item.entries[0];
  if (!first) return 0;
  return first.kind === "note" ? first.event.seq : Math.min(first.step.use?.seq ?? Infinity, first.step.result?.seq ?? Infinity);
}

export function itemLastSeq(item: ChatItem): number {
  if (item.kind === "event") return item.event.seq;
  if (item.kind === "unknown") return item.firstSeq + item.count - 1;
  if (item.kind === "artifacts") return item.seq;
  if (item.kind === "kontext") return item.seq;
  const last = item.entries.at(-1);
  if (!last) return 0;
  return last.kind === "note" ? last.event.seq : Math.max(last.step.use?.seq ?? 0, last.step.result?.seq ?? 0);
}

export function ChatTurns({
  sessionId,
  items,
  expanded,
  onToggleExpand,
  onJump,
  firstNewSeq,
  onOpenVerlauf,
  after,
  sessionRef,
  hostId,
  onOpenFile,
}: {
  sessionId: string;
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
  const [choices, setChoices] = useState(() => loadChoices(sessionId));
  const toggle = (key: string, open: boolean) => {
    setChoices((prev) => {
      const next = { ...prev, [key]: open };
      try {
        sessionStorage.setItem(FOLD_KEY(sessionId), JSON.stringify(next));
      } catch {
        // Gerätezustand ist Bequemlichkeit, kein Fehler.
      }
      return next;
    });
  };
  const dividerAt = firstNewSeq === null ? -1 : items.findIndex((item) => itemLastSeq(item) >= firstNewSeq);
  // EPIC-P92: relative Datei-Links in Antworten führen in den Datei-Tab der eigenen Session.
  const fileLinks: FileLinkContext | undefined = onOpenFile
    ? { sessionId, hrefFor: (path) => fileHash(sessionId, path, hostId ?? undefined), onOpen: (path) => onOpenFile?.(path) }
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
              {t("session.new_since_last_visit_cap")}
            </div>
          )}
          {item.kind === "event" ? (
            <EventRow event={item.event} expanded={expanded.has(item.event.seq)} onToggleExpand={() => onToggleExpand(item.event.seq)} toolResult={undefined} onJump={onJump} sessionRef={sessionRef} showActor={multiActor} fileLinks={fileLinks} hostId={hostId ?? null} />
          ) : item.kind === "artifacts" ? (
            <ArtifactCards item={item} sessionId={sessionId} hostId={hostId} onOpenFile={onOpenFile} />
          ) : item.kind === "kontext" ? (
            <div class="turn-kontext" data-seq={item.seq}>
              <span>{item.text}</span>
            </div>
          ) : item.kind === "unknown" ? (
            <div class="turn-unknown" data-seq={item.firstSeq}>
              <span>
                {item.count} {item.count === 1 ? t("session.unknown_event") : t("session.unknown_events")}
              </span>
              <button type="button" class="link-btn" onClick={onOpenVerlauf}>
                {t("session.view_in_history")}
              </button>
            </div>
          ) : (
            <WorkBlock work={item} open={choices[item.key] ?? item.running} onToggle={(open) => toggle(item.key, open)} sessionRef={sessionRef} />
          )}
          {after(item, items[i + 1])}
        </Fragment>
      ))}
    </>
  );
}

function WorkBlock({ work, open, onToggle, sessionRef }: { work: Work; open: boolean; onToggle: (open: boolean) => void; sessionRef: SessionRef | undefined }) {
  const steps = stepsOf(work);
  const running = currentStep(work);
  const failed = steps.some((s) => s.state === "error");
  return (
    <div class={`turn-work${work.running ? " running" : ""}${open ? " open" : ""}`} data-work={work.key}>
      <button type="button" class="turn-summary" aria-expanded={open} onClick={() => onToggle(!open)}>
        <span class="turn-caret" aria-hidden="true" />
        {/* Schlüssel = läuft/fertig: beim Zugende rastet das Zeichen einmal ein. */}
        <span key={work.running ? "run" : "done"} class={`turn-mark ${work.running ? "mv-breathe" : failed ? "err mv-snap" : "ok mv-snap"}`} aria-hidden="true" />
        <span class="turn-summary-text">{work.running && running ? `${running.verb} ${running.target}`.trim() : workSummary(work)}</span>
      </button>
      {open && (
        <ol class="turn-steps">
          {work.entries.map((entry) =>
            entry.kind === "note" ? (
              <li key={`n${entry.event.seq}`} class={`turn-note ${entry.event.type}`}>
                <WorkNote event={entry.event} />
              </li>
            ) : (
              <StepRow key={entry.step.key} step={entry.step} current={entry.step === running} sessionRef={sessionRef} />
            ),
          )}
        </ol>
      )}
    </div>
  );
}

function WorkNote({ event }: { event: NormalizedEvent }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" class="turn-note-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}><span aria-hidden="true">{open ? "▾" : "▸"}</span> {event.summary}</button>
    {open && <EventDetail event={event} />}
  </>;
}

const STATE_LABEL: Record<Step["state"], string> = { running: t("session.running"), ok: "fertig", error: t("notifications.section_errors"), open: t("session.no_result") };

function StepRow({ step, current, sessionRef }: { step: Step; current: boolean; sessionRef: SessionRef | undefined }) {
  const [detail, setDetail] = useState(false);
  // Nutzerfund 23.11.2026: in der Zug-Ansicht (der üblichen Chat-Ansicht) war ein
  // gelesenes Bild gar nicht zu sehen — die Vorschau hing nur an der flachen
  // Ereignisliste. Also hier dasselbe Bild zeigen, am selben Schritt.
  const treffer = step.use
    ? toolImageHits(step.use, step.result ?? undefined, sessionRef)
    : { direkt: [], vorschlaege: [], nichtGezeigt: 0 };
  return (
    <li class={`turn-step ${step.state}`} data-seq={step.key}>
      <button type="button" class={`turn-step-head${current ? " mv-shimmer" : ""}`} aria-expanded={detail} onClick={() => setDetail((on) => !on)}>
        <span class={`turn-step-mark ${step.state}`} title={STATE_LABEL[step.state]} aria-label={STATE_LABEL[step.state]} />
        <span class="turn-step-verb">{step.verb}</span>
        <span class="turn-step-target mono">{step.target}</span>
        {step.short && <span class="turn-step-short dim">{step.short}</span>}
      </button>
      {treffer.direkt.map((bild) => (
        <ToolImageView key={bild.path} image={bild} />
      ))}
      <ToolImageScan bilder={treffer.vorschlaege} nichtGezeigt={treffer.nichtGezeigt} />
      {detail && (
        <div class="turn-step-io">
          {step.use && <StepPart label={t("composer.input")} event={step.use} />}
          {step.result ? <StepPart label={t("composer.output")} event={step.result} /> : <div class="dim">{STATE_LABEL[step.state]}</div>}
        </div>
      )}
    </li>
  );
}

function StepPart({ label, event }: { label: string; event: NormalizedEvent }) {
  return (
    <div class="turn-step-part">
      <span class="field-label">{label}</span>
      <EventDetail event={event.type === "tool_use" ? { ...event, payload: { text: JSON.stringify((event.payload as { input?: unknown }).input ?? event.payload, null, 2) } } : event} />
    </div>
  );
}
