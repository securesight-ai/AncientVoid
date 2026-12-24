import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import { EventDetail } from "./EventDetail.tsx";
import { ToolImageView, ToolImageScan } from "./ToolImages.tsx";
import type { ChatLevel } from "../domain/chat-level.ts";
import { activityOf, currentStep, stepsOf, workSummary, type Step, type Work } from "../domain/turns.ts";
import { toolImageHits, type SessionRef } from "../domain/tool-image.ts";
import { tSession } from "../i18n.ts";

/** „Führt aus: npm test“, „Denkt …“ — was gerade geschieht, in einer Zeile. */
function activityText(work: Work, stream: "thinking" | "answering" | null): string {
  const now = activityOf(work, stream);
  if (now.kind === "thinking") return tSession("session.activity_thinking");
  if (now.kind === "answering") return tSession("session.activity_answering");
  return now.target ? `${now.verb}: ${now.target}` : `${now.verb} …`;
}

export function WorkBlock({ work, level, stream, open, onToggle, sessionRef, selected, toggleStep, inspect, revealed }: {
  work: Work;
  level: ChatLevel;
  stream: "thinking" | "answering" | null;
  open: boolean;
  onToggle: (open: boolean) => void;
  sessionRef: SessionRef | undefined;
  selected: number | null;
  toggleStep: (key: number) => void;
  inspect: boolean;
  /** `data-seq` der Zeile, die eine Fundstelle offen verlangt. */
  revealed: number | null;
}) {
  const steps = stepsOf(work);
  const running = currentStep(work);
  // Im Überblick bleibt Denken auch in der aufgeklappten Arbeit weg — es steht ab „Details“.
  const entries = level === "overview" ? work.entries.filter((entry) => entry.kind === "step" || entry.event.type !== "thinking") : work.entries;
  const line = !work.running ? workSummary(work) : level === "overview" ? activityText(work, stream) : running ? `${running.verb} ${running.target}`.trim() : workSummary(work);
  const failed = steps.some((s) => s.state === "error");
  return (
    <div class={`turn-work${work.running ? " running" : ""}${open ? " open" : ""}`} data-work={work.key}>
      <button type="button" class="turn-summary" aria-expanded={open} onClick={() => onToggle(!open)}>
        <span class="turn-caret" aria-hidden="true" />
        {/* Schlüssel = läuft/fertig: beim Zugende rastet das Zeichen einmal ein. */}
        <span key={work.running ? "run" : "done"} class={`turn-mark ${work.running ? "mv-breathe" : failed ? "err mv-snap" : "ok mv-snap"}`} aria-hidden="true" />
        <span class="turn-summary-text">{line}</span>
      </button>
      {open && (
        <ol class="turn-steps">
          {entries.map((entry) =>
            entry.kind === "note" ? (
              <li key={`n${entry.event.seq}`} class={`turn-note ${entry.event.type}`} data-seq={entry.event.seq}>
                <WorkNote key={`${inspect}-${revealed === entry.event.seq}`} event={entry.event} initiallyOpen={inspect || revealed === entry.event.seq} />
              </li>
            ) : (
              <StepRow selected={selected === entry.step.key} toggleRun={() => toggleStep(entry.step.key)}
                initiallyOpen={inspect} revealed={revealed === entry.step.key} key={`${entry.step.key}-${inspect}-${revealed === entry.step.key}`} step={entry.step} current={entry.step === running} sessionRef={sessionRef} />
            ),
          )}
        </ol>
      )}
    </div>
  );
}

function WorkNote({ event, initiallyOpen }: { event: NormalizedEvent; initiallyOpen: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return <>
    <button type="button" class="turn-note-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}><span aria-hidden="true">{open ? "▾" : "▸"}</span> {event.summary}</button>
    {open && <EventDetail event={event} />}
  </>;
}

const STATE_LABEL: Record<Step["state"], string> = { running: t("session.running"), ok: "fertig", error: t("notifications.section_errors"), open: tSession("session.no_result") };

function StepRow({ step, current, sessionRef, selected, toggleRun, initiallyOpen, revealed }: {
  step: Step;
  current: boolean;
  sessionRef: SessionRef | undefined;
  selected: boolean;
  toggleRun: () => void;
  initiallyOpen: boolean;
  revealed: boolean;
}) {
  // Eine Ausführung folgt der Auswahl des Zugs (nur die neueste steht offen), außer eine Fundstelle verlangt sie.
  const follows = step.kind === "run";
  const [open, setOpen] = useState(revealed || (initiallyOpen && !follows));
  const detail = open || (follows && selected);
  const toggle = follows && !open ? toggleRun : () => setOpen(!open);
  // Nutzerfund 23.11.2026: in der Zug-Ansicht (der üblichen Chat-Ansicht) war ein
  // gelesenes Bild gar nicht zu sehen — die Vorschau hing nur an der flachen
  // Ereignisliste. Also hier dasselbe Bild zeigen, am selben Schritt.
  const treffer = step.use
    ? toolImageHits(step.use, step.result ?? undefined, sessionRef)
    : { direkt: [], vorschlaege: [], nichtGezeigt: 0 };
  return (
    <li class={`turn-step ${step.state}`} data-seq={step.key}>
      <button type="button" class={`turn-step-head${current ? " mv-shimmer" : ""}`} aria-expanded={detail} onClick={toggle}>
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
          {step.use && <StepPart label={tSession("session.input")} event={step.use} />}
          {step.result ? <StepPart label={tSession("session.output")} event={step.result} /> : <div class="dim">{STATE_LABEL[step.state]}</div>}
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
