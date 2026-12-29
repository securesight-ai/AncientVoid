import { Fragment, type ComponentChildren, type ComponentProps } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { HeadState } from "../domain/head-state.ts";
import { tSession } from "../i18n.ts";
import { HeadIcon, type HeadIconName } from "./HeadIcon.tsx";

export interface HeadBarProps {
  state: HeadState;
  /** Verbindung und roher Zustand der Session, nur als Merkmal am Kopf. */
  connection?: string | undefined;
  status?: string | undefined;
  /** Fortschritt in Prozent; null heißt: es gibt keine Liste, der Ring kreist nur. */
  percent: number | null;
  /** Steht statt des Rings, solange es nichts anzuzeigen gibt (neue Unterhaltung). */
  mark?: ComponentChildren;
  /** Was ein Tipp auf den Ring tut. Ohne Aktion ist er nur Anzeige. */
  action?: { label: string; run: () => void } | undefined;
  title: string;
  /** Ein Satz: was gerade geschieht. */
  live: string;
  count?: { done: number; total: number } | null;
  open: boolean;
  onOpen: (open: boolean) => void;
  back?: { label: string; run: () => void } | undefined;
  /** Griff und Nummer einer Kachel, sichtbar mit dem Zeiger. */
  start?: ComponentChildren;
  /** Meldet sich nur, wenn etwas knapp wird. */
  hint?: ComponentChildren;
  /** Du bist dran: der Weg zur Antwort. */
  ask?: ComponentChildren;
  views?: ComponentChildren;
  end?: ComponentChildren;
  /** Alles Weitere, aufgeklappt; die linke Spalte trägt den großen Ring und die Knöpfe. */
  lead: ComponentChildren;
  children: ComponentChildren;
}

/** Zeichen in der Mitte des Rings. */
const GLYPH: Record<HeadState, string> = {
  working: "M17 15.500v9M23 15.500v9",
  paused: "M17.500 15l7.500 5-7.500 5z",
  asks: "M20 13.500v8M20 26v.01",
  done: "M13.500 20.500 18 25l8.500-9.500",
  quiet: "M14.500 20.500 18.500 24.500l7-8",
  error: "M26 18.500a6.300 6.300 0 1 0 .2 3M26.300 14.500v4h-4",
};
const CLOSE_MS = 520;

/**
 * Der Kopf eines Gesprächs: eine Zeile statt neun. Der Ring trägt Zustand, Fortschritt und die nächste Handlung; ein Tipp auf den
 * Titel öffnet den Rest, dabei wächst derselbe Ring zur großen Anzeige.
 */
export function HeadBar(props: HeadBarProps) {
  const { state, percent, action, title, live, count, open, onOpen } = props;
  const root = useRef<HTMLElement>(null);
  // Beim Schließen bleibt der Inhalt stehen, bis die Bewegung zu Ende ist.
  const [shown, setShown] = useState(open);
  // Angekommen, gehört der große Ring zum Inhalt und rollt mit ihm; bis dahin fliegt der aus der Zeile.
  const [landed, setLanded] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) {
      setShown(true);
      const timer = setTimeout(() => setLanded(true), CLOSE_MS);
      return () => clearTimeout(timer);
    }
    panel.current?.scrollTo(0, 0);
    setLanded(false);
    const timer = setTimeout(() => setShown(false), CLOSE_MS);
    return () => clearTimeout(timer);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent): void => {
      if (e.target instanceof Element && !root.current?.contains(e.target) && !e.target.closest('[role="dialog"]')) onOpen(false);
    };
    const escape = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      onOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, onOpen]);

  const ring = (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle class="track" cx="20" cy="20" r="18" />
      <circle class="arc" cx="20" cy="20" r="18" pathLength={100} />
      <circle class="glint" cx="20" cy="20" r="18" pathLength={100} />
      <circle class="disc" cx="20" cy="20" r="18" />
      <path class="glyph" d={GLYPH[state]} />
      <text class="num" x="20.300" y="23.700" font-size="10.500">{percent === null ? "" : `${percent} %`}</text>
    </svg>
  );
  return (
    <header ref={root} class="head" data-state={state} data-connection={props.connection} data-status={props.status} data-open={open} data-landed={landed && open ? "" : undefined} data-plan={percent === null ? "none" : "yes"} data-rest={state === "quiet" && percent !== null && percent < 100 ? "" : undefined} data-back={props.back ? "" : undefined} style={`--p: ${percent ?? 0}`}>
      {/* Feste Schlüssel: Wechselt der Ring zwischen Knopf und Anzeige, darf der Rest der Zeile nicht umgehängt werden, sonst
       * schließt sich ein gerade offenes Menü. */}
      <div class="head-bar">
        {props.start && <span key="start" class="head-start">{props.start}</span>}
        {props.back && (
          <button key="back" class="head-back" type="button" aria-label={props.back.label} title={props.back.label} onClick={props.back.run}>
            <HeadIcon name="back" />
          </button>
        )}
        {props.mark ? (
          <span key="mark" class="head-mark">{props.mark}</span>
        ) : action && !open ? (
          <button key="knopf" class="head-ring" type="button" aria-label={action.label} title={action.label} onClick={action.run}>{ring}</button>
        ) : (
          <span key="ring" class="head-ring">{ring}</span>
        )}
        <button key="title" class="head-title" type="button" aria-expanded={open} onClick={() => onOpen(!open)}>
          <span class="head-name"><b>{title}</b><HeadIcon name="chevron" /></span>
          <span class="head-live" role="status">
            <span class="head-live-text" key={live}>{live}</span>
            {count && (
              <span class="head-count">
                <span class="is-long">{tSession("session.head_count", count)}</span>
                <span class="is-short" aria-hidden="true">{`${count.done}/${count.total}`}</span>
              </span>
            )}
          </span>
        </button>
        <Fragment key="hint">{props.hint}</Fragment>
        {props.ask && <span key="ask" class="head-ask">{props.ask}</span>}
        <Fragment key="views">{props.views}</Fragment>
        {props.end && <span key="end" class="head-end">{props.end}</span>}
      </div>
      <div class="head-panel" inert={!open}>
        <div class="head-panel-clip">
          {shown && (
            <div class="head-panel-in" ref={panel}>
              <div class="head-lead"><span class="head-slot" aria-hidden="true">{landed && percent !== null && <span class="head-ring">{ring}</span>}</span>{props.lead}</div>
              {props.children}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

/** Eine Zeile unter „Auf einen Blick“. */
export function HeadFact({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Der Balken zeigt, wie viel belegt ist; Zahl und Wort stehen daneben. */
export const HeadMeter = ({ percent }: { percent: number }) => <span class="head-meter" style={`--v: ${percent}%`} aria-hidden="true" />;

export interface HeadActionProps extends Omit<ComponentProps<"button">, "icon" | "class"> {
  icon: HeadIconName;
  label: string;
  /** Eine Zeile Erklärung; das Feld wird dann breit, das Zeichen steht links. */
  hint?: string;
  danger?: boolean;
}

/** Ein Feld der Aktionsleiste: Zeichen und Wort, alle gleich breit. */
export function HeadAction({ icon, label, hint, danger, ...rest }: HeadActionProps) {
  return (
    <button type="button" class={`head-action${hint ? " has-hint" : ""}${danger ? " is-danger" : ""}`} {...rest}>
      <HeadIcon name={icon} />
      <span class="head-action-label">{label}{hint && <small>{hint}</small>}</span>
    </button>
  );
}

/** Die Leiste selbst: eine Fläche, damit die Aktionen zusammengehören und nicht im Raum stehen. */
export const HeadActions = ({ label, children }: { label: string; children: ComponentChildren }) => <div class="head-actions" role="group" aria-label={label}>{children}</div>;

export interface HeadPlanTask {
  id: string;
  title: string;
  status: string;
  description?: string | undefined;
}

/** Trägt eine Aufgabe mehr als ihren Titel, klappt sie einzeln auf. */
const taskText = ({ title, description }: HeadPlanTask) => (description ? <details class="head-task"><summary>{title}</summary><p>{description}</p></details> : <span>{title}</span>);

/** Erledigtes in einer Zeile zum Aufklappen, darunter was läuft und was kommt. `note`: der letzte Zwischenstand in Worten. */
export function HeadPlan({ tasks, note }: { tasks: readonly HeadPlanTask[]; note?: string | null }) {
  const done = tasks.filter((task) => task.status === "completed");
  const dropped = tasks.filter((task) => task.status === "cancelled");
  const rest = tasks.filter((task) => task.status === "in_progress" || task.status === "pending");
  return (
    <section class="head-plan" aria-label={tSession("session.plan_label")} data-testid="session-plan">
      <h2>{tSession("session.head_tasks")}</h2>
      {done.length > 0 && (
        <details class="head-done">
          <summary><HeadIcon name="check" /><span>{tSession("session.head_plan_done", { n: done.length })}</span></summary>
          <ul>{[...done, ...dropped].map((task) => <li key={task.id} class={task.status === "cancelled" ? "is-dropped" : ""}>{taskText(task)}</li>)}</ul>
        </details>
      )}
      <ul>
        {rest.map((task) => (
          <li key={task.id} class={task.status === "in_progress" ? "is-now" : "is-next"}><i aria-hidden="true" />{taskText(task)}</li>
        ))}
      </ul>
      {note && <p class="dim">{note}</p>}
    </section>
  );
}
