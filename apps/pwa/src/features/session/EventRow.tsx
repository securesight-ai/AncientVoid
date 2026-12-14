import { t } from "../../shared/i18n/index.ts";
import { fmtDateTime, fmtTime, fmtNumber } from "../../shared/i18n/format.ts";
import { stampLabel } from "../../shared/i18n/day-label.ts";
import { memo } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { useSessionApi } from "./application/use-session-api.ts";
import { fetchEventBlob, useFullEvent } from "./application/event-blobs.ts";
import { type NormalizedEvent } from "../../shared/ws.ts";
import { isOffloaded, visibleEventText, withBlobPayload } from "./domain/event-text.ts";
import { isEmptyThinking, toolIdOf } from "./domain/event-filter.ts";
import { Markdown, type FileLinkContext } from "../../shared/ui/index.ts";
import { sessionAttachments, type SessionAttachmentRef } from "./application/frame.ts";
import { SpeakButton } from "../../shared/SpeakButton.tsx";
import { copyIntoShelf } from "../../shared/clipboard-copy.ts";
import { pageHash } from "../../app/route.ts";
import { preselectProject, preselectPrompt } from "./infrastructure/new-session-prefill.ts";
import { accessInstructionPrompt, accessPurposeLabel } from "./presentation/access-instruction.ts";
import type { AccessKind } from "@ancientvoid/contracts";
import { bildpfad, toolImageHits, type SessionRef, type ToolImageRef } from "./domain/tool-image.ts";

/**
 * Den Vorschau-Block mitten in den sichtbaren Ausschnitt holen. `scrollIntoView`
 * scheitert hier subtil: der Chat-Ausschnitt ist niedrig, oben klebt der
 * Tagesabschnitt, unten das Eingabefeld — mit Randabstanden kann der Browser nie
 * beide Grenzen halten, und die Bildunterschrift verschwand unter dem
 * Eingabefeld (gemessen: Unterschrift y 457 bei Ausschnittende 436). Also selbst
 * rechnen: zentrieren, wenn es passt; sonst oben unter den klebenden Kopf rücken.
 */
function zeigeBlockVollstaendig(block: HTMLElement | null): void {
  if (!block) return;
  let rahmen: HTMLElement | null = block.parentElement;
  while (rahmen && rahmen.scrollHeight <= rahmen.clientHeight + 2) rahmen = rahmen.parentElement;
  if (!rahmen) return;
  const r = rahmen.getBoundingClientRect();
  const b = block.getBoundingClientRect();
  const obenGrenze = r.top + 34; // Platz für den klebenden Tagesabschnitt
  const platz = r.bottom - 8 - obenGrenze;
  // Passt der Block zwischen Kopf und Eingabefeld, oben einhängen; sonst am
  // unteren Rand — die Bildunterschrift ist wichtiger als die dritte Zeile Chips.
  const ziel = b.height <= platz ? obenGrenze : r.bottom - 8 - b.height;
  rahmen.scrollTop += b.top - ziel;
}

/**
 * Dateien, die ein Werkzeug nur im Ausgabe-Text nennt (Shell-Ausgabe mit
 * Dateinamen). Erst Chips, das Bild holt der Hub erst auf Zuruf — eine `ls` mit
 * 30 Namen lädt nicht 30 Bilder.
 */
export function ToolImageScan({ bilder, nichtGezeigt = 0 }: { bilder: ToolImageRef[]; nichtGezeigt?: number }) {
  const [offen, setOffen] = useState<string[]>([]);
  const block = useRef<HTMLDivElement>(null);
  const erster = useRef(true);
  // Chips und Bilder zusammen im Ausschnitt — und **nach** dem Rendern gerechnet:
  // der Klick ändert die Blockhöhe erst im nächsten Tick, eine Rechnung vorher
  // richtet sich an einem Block aus, den es gleich nicht mehr gibt.
  const neuEinhaengen = () => zeigeBlockVollstaendig(block.current);
  useEffect(() => {
    if (erster.current) {
      erster.current = false;
      return;
    }
    neuEinhaengen();
  }, [offen]);
  if (bilder.length === 0) return null;
  const offenSet = new Set(offen);
  const umschalten = (schluessel: string) => {
    setOffen((vorher) => (vorher.includes(schluessel) ? vorher.filter((p) => p !== schluessel) : [...vorher, schluessel]));
  };
  return (
    <div class="tool-image-scan" ref={block}>
      <div class="tool-image-scan-row">
        <span class="tool-image-scan-note dim">{t("session.tool_image_note")}</span>
        {bilder.map((bild) => {
          const schluessel = bildpfad(bild);
          const auf = offenSet.has(schluessel);
          return (
            <button
              key={schluessel}
              class="link-btn tool-image-chip"
              aria-expanded={auf}
              onClick={() => umschalten(schluessel)}
            >
              {bild.name} <span class="dim">{auf ? t("session.tool_image_hide") : t("session.tool_image_show")}</span>
            </button>
          );
        })}
        {nichtGezeigt > 0 ? (
          <span class="tool-image-scan-note dim">{t("session.tool_image_more", { count: String(nichtGezeigt) })}</span>
        ) : null}
      </div>
      {offen.length > 0 ? (
        <div class="tool-image-scan-bilder">
          {bilder
            .filter((bild) => offenSet.has(bildpfad(bild)))
            .map((bild) => (
              <ToolImageView key={`vorschau-${bildpfad(bild)}`} image={bild} nachLaden={neuEinhaengen} />
            ))}
        </div>
      ) : null}
    </div>
  );
}

/** Bildvorschau zu einem gelesenen Bild — Bytes vom Hub, Token im Header. */
export function ToolImageView({ image, nachLaden }: { image: ToolImageRef; nachLaden?: () => void }) {
  const api = useSessionApi();
  const [url, setUrl] = useState("");
  const [fehler, setFehler] = useState("");
  const [kaputt, setKaputt] = useState(false);
  useEffect(() => {
    let lebt = true;
    let objectUrl = "";
    setUrl("");
    setFehler("");
    setKaputt(false);
    api
      .toolImageBlobUrl(image.target, image.path)
      .then((u) => {
        objectUrl = u;
        if (lebt) {
          setUrl(u);
          // Byte für Byte wächst der Block erst jetzt — neu einhängen, sonst steht
          // die Bildunterschrift wieder unter dem Eingabefeld.
          nachLaden?.();
        } else URL.revokeObjectURL(u);
      })
      .catch(() => {
        if (lebt) {
          setFehler(t("session.tool_image_missing"));
          nachLaden?.();
        }
      });
    return () => {
      lebt = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, image.target, image.path]);
  return (
    <div class="tool-image">
      {url && !kaputt ? (
        <a class="tool-image-link" href={url} target="_blank" rel="noopener" title={t("session.tool_image_open")}>
          <img
            src={url}
            alt={image.name}
            loading="lazy"
            decoding="async"
            onError={() => setKaputt(true)}
            onLoad={() => nachLaden?.()}
          />
        </a>
      ) : null}
      <div class="tool-image-meta">
        <span class="dim">{image.name}</span>
        {url ? (
          <a class="link-btn" href={url} target="_blank" rel="noopener">
            {t("session.tool_image_open")}
          </a>
        ) : null}
        {fehler ? <span class="dim">{fehler}</span> : null}
        {kaputt ? <span class="dim">{t("session.tool_image_kaputt")}</span> : null}
      </div>
    </div>
  );
}

function toolAnchor(toolId: string, side: "use" | "result"): string {
  return `tool-${side}-${toolId}`;
}

function eventDetail(event: NormalizedEvent): string {
  const payload = event.payload;
  for (const key of ["text", "output", "error"] as const) {
    const value = payload[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return event.summary;
  }
}

export function EventDetail({ event }: { event: NormalizedEvent }) {
  const api = useSessionApi();
  const [blob, setBlob] = useState<string | null>(null);
  useEffect(() => {
    if (!event.blobRef) return;
    let alive = true;
    fetchEventBlob(api, event)
      .then((text) => {
        if (alive) setBlob(isOffloaded(event) ? eventDetail(withBlobPayload(event, text)) : text);
      })
      .catch(() => {
        if (alive) setBlob(t("session.details_load_failed"));
      });
    return () => {
      alive = false;
    };
  }, [api, event.blobRef, event.sessionId]);
  return <pre class="event-detail">{blob ?? eventDetail(event)}</pre>;
}

function onCardClick(ev: { target: EventTarget | null }, toggle: () => void) {
  const target = ev.target as HTMLElement | null;
  if (target?.closest("button, a")) return;
  toggle();
}

function EventRowView({
  event: rowEvent,
  expanded,
  onToggleExpand,
  toolResult,
  onJump,
  sessionRef,
  showActor = false,
  fileLinks,
  hostId,
}: {
  event: NormalizedEvent;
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
}) {
  const { event, state: fullText } = useFullEvent(rowEvent, useSessionApi());
  const time = stampLabel(event.ts);
  const blobNote = event.blobRef ? " ⛁" : "";
  const toolId = toolIdOf(event);
  const visible = visibleEventText(event);

  if (isEmptyThinking(event)) {
    // BUG-0046: the provider withheld the text — one quiet line, nothing to expand or copy.
    return (
      <div class="event thinking" data-testid="withheld" data-seq={event.seq}>
        <div class="meta">
          <span>#{event.seq} {t("session.dot_thinking")}</span>
          <span>{time}</span>
        </div>
        <div class="summary">{t("session.provider_no_thinking_text")}</div>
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
            {expanded ? "▾" : "▸"} #{event.seq} {t("session.dot_thinking")}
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

  if (event.type === "tool_use" && toolId) {
    const state: "running" | "ok" | "error" = !toolResult ? "running" : toolResult.payload.isError ? "error" : "ok";
    return (
      <div id={toolAnchor(toolId, "use")} class={`event tool_use${expanded ? " expanded" : ""}`} data-seq={event.seq} onClick={(ev) => onCardClick(ev, onToggleExpand)}>
        <div class="meta">
          <span>
            #{event.seq} {t("session.dot_tool_use")}
            {blobNote}
          </span>
          <span>{time}</span>
        </div>
        <div class="row">
          <span class={`tool-status ${state}`}>{state}</span>
          {toolResult && (
            <button class="link-btn" onClick={() => onJump(toolAnchor(toolId, "result"))}>
              {t("session.to_result_down")}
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
            #{event.seq} {t("session.dot_tool_result")}
            {blobNote}
          </span>
          <span>{time}</span>
        </div>
        <div class="row">
          <button class="link-btn" onClick={() => onJump(toolAnchor(toolId, "use"))}>
            {t("session.up_to_call")}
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
          {skillNote && <span class="badge waiting"> {t("session.started_with")} {skillNote}</span>}
        </div>
        {expanded && <EventDetail event={rowEvent} />}
      </div>
    );
  }

  const access = accessNoticeOf(event);
  if (access) return <AccessNotice event={event} notice={access} time={time} project={sessionRef?.project} />;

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
  const klappbar = eventDetail(event) !== visible;
  const klapp = klappbar ? (expanded ? " expanded" : "") : " no-detail";
  return (
    <div class={`event ${event.type}${prompt ? " own" : ""}${providerError ? " provider-error" : ""}${klapp}`} data-seq={event.seq} onClick={klappbar ? (ev) => onCardClick(ev, onToggleExpand) : undefined}>
      <div class="meta">
        <span title={prompt && typeof device === "string" && device ? device : undefined}>
          {prompt ? t("session.you_suffix", { "suffix": showActor && typeof device === "string" && device ? ` · ${device}` : "" }) : `#${event.seq} · ${event.type}`}
          {blobNote}
        </span>
        <span>{time}</span>
      </div>
      {event.type === "assistant" ? (
        <Markdown class="summary prose" text={visible} fileLinks={fileLinks} />
      ) : (
        <div class="summary prose">{visible}</div>
      )}
      {fullText !== "ok" && (
        <div class={`dim full-text-note${fullText === "failed" ? " failed" : ""}`}>
          {fullText === "loading" ? t("session.long_text_loading") : t("session.text_truncated")}
        </div>
      )}
      {prompt && Array.isArray((event.payload as { attachments?: unknown }).attachments) &&
        sessionAttachments().renderChips({ refs: (event.payload as { attachments: SessionAttachmentRef[] }).attachments, hostId })}
      {typeof errorDetail === "string" && <div class="dim">{errorDetail}</div>}
      {(event.type === "assistant" || prompt) && <CopyButton text={visibleEventText(event)} />}
      {/* EPIC-P75: Antworten am Lauf-Ende sind hörbar — voller sichtbarer Text, am Cap sichtbar gekürzt. */}
      {event.type === "assistant" && <SpeakButton text={visible} />}
      {klappbar && expanded && <EventDetail event={rowEvent} />}
    </div>
  );
}

interface Access {
  kind: "access.needed" | "access.secret_seen";
  name: string;
  path: string;
  present: boolean;
  /** T97.10: sudo gets no password with the broker; the path is the rules file. */
  rule: boolean;
  /** Issue #171: die Erkennungsart sagt, wofür der Eintrag gebraucht wird —
   * der Wert selbst bleibt draußen (ADR-0137), die Tür darf benannt werden. */
  access?: AccessKind;
}

export function accessNoticeOf(event: NormalizedEvent): Access | null {
  const { kind, name, path, present, rule, access } = event.payload as { kind?: unknown; name?: unknown; path?: unknown; present?: unknown; rule?: unknown; access?: unknown };
  if (event.type !== "system" || (kind !== "access.needed" && kind !== "access.secret_seen")) return null;
  const art = access === "sudo" || access === "ssh" || access === "database" || access === "api" ? access : undefined;
  return typeof name === "string" && typeof path === "string" ? { kind, name, path, present: present === true, rule: rule === true, ...(art ? { access: art } : {}) } : null;
}

/** Der Anleitungsknopf: dasselbe Prefill wie die Suche — Formular öffnet
 * vorbefüllt, den Start betätigt der Mensch selbst. */
function askAgentForInstructions(notice: Access, project: string | undefined): void {
  preselectPrompt(accessInstructionPrompt(notice));
  if (project) preselectProject(project);
  location.hash = pageHash("new");
}

/** EPIC-P97: where to enter the access by hand — path and entry name, never a value. */
export function AccessNotice({ event, notice, time, project }: { event: NormalizedEvent; notice: Access; time: string; project?: string }) {
  const keyFile = notice.name === "PRIVATE_KEY";
  const purpose = accessPurposeLabel(notice.access);
  const title =
    notice.kind === "access.secret_seen" ? t("session.access_secret_seen") : notice.present ? t("session.access_failed") : t("session.access_needed");
  return (
    <div class="event system access-notice" data-seq={event.seq} data-testid="access-notice">
      <div class="meta">
        <span>#{event.seq} · {event.type}</span>
        <span>{time}</span>
      </div>
      <strong class="access-title">{title}</strong>
      <div class="summary prose">
        {keyFile
          ? t("session.access_key_file")
          : notice.rule
            ? t("session.access_sudo_rule")
            : notice.present
              ? t("session.access_check", { name: notice.name })
              : t("session.access_enter", { name: notice.name })}
      </div>
      {purpose && <div class="dim access-purpose">{t("session.access_purpose", { purpose })}</div>}
      {!keyFile && (
        <>
          <code class="access-path">{notice.path}</code>
          <CopyButton text={notice.path} />
        </>
      )}
      <button type="button" class="link-btn access-ask" onClick={() => askAgentForInstructions(notice, project)}>
        {t("session.access_ask")}
      </button>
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

/** T8.4: take an answer along — one tap, no selecting on a phone. */
function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState<"" | "ok" | "fail">("");
  return (
    <button
      type="button"
      class="link-btn copy-btn"
      onClick={(ev) => {
        ev.stopPropagation();
        void copyIntoShelf(text, "eintrag").then((ok) => setDone(ok ? "ok" : "fail"));
        setTimeout(() => setDone(""), 1500);
      }}
    >
      {done === "ok" ? t("session.copied") : done === "fail" ? t("session.not_allowed") : t("session.copy")}
    </button>
  );
}

/** EPIC-P18 T18.6 (K2 with four tiles): a row renders again only when what
 * it shows changed. Every WS batch re-rendered up to 500 rows per tile —
 * p95 880 ms with four tiles at 30 ev/s. The callbacks are left out on
 * purpose: they are recreated each render but do the same for this row. */
export const EventRow = memo(
  EventRowView,
  (a, b) => a.event === b.event && a.expanded === b.expanded && a.toolResult === b.toolResult && a.sessionRef === b.sessionRef && a.showActor === b.showActor,
);
