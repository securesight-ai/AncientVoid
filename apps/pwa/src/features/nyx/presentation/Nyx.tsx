import { ATLAS, type Companion } from "../domain/companion.ts";
import { t } from "../../../shared/i18n/index.ts";
import type { ComponentChildren } from "preact";
import { Sheet, Button } from "../../../shared/ui/index.ts";
import { createPortal } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { useNyxAnswer } from "../application/use-nyx.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { decidableOnCard } from "../domain/decidable.ts";
import { useNyxFrame } from "../application/frame-context.ts";
import type { NyxApproval, NyxSession, NyxShell } from "../application/ports.ts";
import { nyxSentence } from "../application/nyx-sentence.ts";
import { NYX_SPRITE, nyxSummary, type NyxState, type NyxSummary } from "../domain/nyx-state.ts";
import { projectName } from "../domain/project-name.ts";
import { tNyx } from "../i18n.ts";

export const original = (): Companion => ({
  id: "", name: tNyx("nyx.nyx"), image: import.meta.env.BASE_URL + "nyx/nyx-atlas.png", timing: ATLAS.map((s) => s.ms),
});

export function useGallery() {
  const { gallery } = useNyxFrame();
  const [value, setValue] = useState(gallery.read);
  useEffect(() => gallery.subscribe(() => setValue(gallery.read())), [gallery]);
  return value;
}

function spriteOf(state: NyxState | "success", figure: Companion): { from: number; n: number; ms: number } {
  const name = state === "success" ? state : NYX_SPRITE[state];
  let from = 0;
  for (const [index, s] of ATLAS.entries()) {
    if (s.state === name) return { from, n: s.frames, ms: figure.timing[index] ?? s.ms };
    from += s.frames;
  }
  return { from: 0, n: 1, ms: 130 };
}

/** Nyx als Bild — nur `transform` bewegt (K2); ohne Bewegung oder offline steht das erste Bild. */
function useFigure() {
  const gallery = useGallery();
  return gallery.items.find((item) => item.id === gallery.active) ?? original();
}

export function NyxSprite({ state, size = 32 }: { state: NyxState; size?: number }) {
  const figure = useFigure();
  return <Sprite figure={figure} state={state} size={size} />;
}

export function Sprite({ figure, state, size }: { figure: Companion; state: NyxState | "success"; size: number }) {
  const { from, n, ms } = spriteOf(state, figure);
  return (
    <span class={`nyx-sprite nyx-${state}`} style={`--nyx-size:${size}px;--from:${from};--n:${n};--ms:${ms}`} aria-hidden="true">
      <img key={state} src={figure.image} alt="" width={size * 33} height={size} />
    </span>
  );
}

/** Wohin der Weg in die Session führt: im Hauptfenster der Hash, im eigenen Fenster ein Session-Fenster. */
type OpenSession = (sessionId: string, hostId: string | null) => void;
const openInApp = (shell: NyxShell, sessionId: string, hostId: string | null): void => {
  location.hash = shell.sessionHash(sessionId, hostId);
};

const sessionName = (s: NyxSession | undefined, req: NyxApproval) =>
  s?.title ?? (s ? projectName(s.project) : undefined) ?? req.sessionId.slice(0, 8);

/** Eine wartende Anfrage im Blatt: Frage mit Optionen, entscheidbare Freigabe — oder der Weg in die Session. */
function NyxItem({ req, session, onDone, onOpen }: { req: NyxApproval; session: NyxSession | undefined; onDone: () => void; onOpen: OpenSession }) {
  const nyxFrame = useNyxFrame();
  const { busy, error, answer } = useNyxAnswer(req.id, onDone);
  const ui = nyxFrame.approvalsUi;
  const open = () => onOpen(req.sessionId, remoteHost(session?.hostId));
  const questions = req.tool?.questions;
  return (
    <li class="nyx-item" data-approval={req.id}>
      <button type="button" class="link-btn nyx-item-session" onClick={open}>
        {sessionName(session, req)}
      </button>
      {questions && questions.length > 0 ? (
        ui.renderQuestionForm({
          questions,
          busy,
          preselect: true,
          oneTap: true,
          onAnswer: (a) => void answer("approve", a),
          onReject: () => void answer("reject"),
        })
      ) : decidableOnCard(req) ? (
        ui.renderCardDecision({ req, onDecided: onDone })
      ) : (
        <div class="nyx-item-elsewhere">
          <span>{req.reasonRequired ? tNyx("nyx.needs_reason") : tNyx("nyx.needs_passkey")}</span>
          <Button onClick={open}>
            {tNyx("nyx.decide_in_session")}
          </Button>
        </div>
      )}
      {error && <div class="reply-error">{error}</div>}
    </li>
  );
}

function useNyx(online: boolean, sessions: readonly NyxSession[], approvals: readonly NyxApproval[]) {
  const { display } = useNyxFrame();
  const pending = approvals.filter((a) => a.status === "pending");
  const summary: NyxSummary = nyxSummary(
    {
      online,
      sessions,
      pendingApprovals: pending.length,
      questionSessions: pending.filter((a) => (a.tool?.questions?.length ?? 0) > 0).map((a) => a.sessionId),
    },
    display.state,
  );
  // Was zuerst abläuft, steht oben.
  const queue = [...pending].sort((a, b) => a.timeoutAt.localeCompare(b.timeoutAt));
  return { summary, sentence: nyxSentence(summary), queue };
}

/** Inhalt des Blatts — im Hauptfenster als Overlay, am PC auch als eigenes Fenster (ADR-0068). */
function NyxPanel({ online, sessions, approvals, onChanged, onOpen, actions, children }: { children?: ComponentChildren; online: boolean; sessions: readonly NyxSession[]; approvals: readonly NyxApproval[]; onChanged: () => void; onOpen: OpenSession; actions?: ComponentChildren }) {
  const { summary, sentence, queue } = useNyx(online, sessions, approvals);
  const byId = new Map(sessions.map((s) => [s.id, s]));
  return (
    <>
      <div class="nyx-sheet-head">
        <NyxSprite state={summary.state} size={64} />
        <p class="nyx-sentence">{sentence}</p>
        {actions}
      </div>
      {children}
      {queue.length === 0 ? (
        <p class="dim nyx-empty">{tNyx("nyx.nothing_waits")}</p>
      ) : (
        <ul class="nyx-list">
          {queue.map((req) => (
            <NyxItem key={req.id} req={req} session={byId.get(req.sessionId)} onDone={onChanged} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * EPIC-P43 T43.8: die kleine Nyx zeigt den Gesamtzustand; Antippen öffnet das Blatt mit allen wartenden
 * Freigaben und Fragen über alle Sessions. Nyx' Satz ist eine feste Vorlage (nyx-state.ts), nie Agenten-Text.
 */
export function NyxButton({ online, sessions, approvals, onChanged, details }: { details?: (close: () => void) => ComponentChildren; online: boolean; sessions: readonly NyxSession[]; approvals: readonly NyxApproval[]; onChanged: () => void }) {
  const nyxFrame = useNyxFrame();
  const figure = useFigure();
  const [open, setOpen] = useState(false);
  const { summary, sentence, queue } = useNyx(online, sessions, approvals);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    // Fokus rein/zurück übernimmt Sheet (useOverlayFocus). Esc: Registry + Sheet.
    const off = nyxFrame.shell.registerShortcut("nyx.close", (e) => {
      e.preventDefault();
      setOpen(false);
    });
    return off;
  }, [open]);
  return (
    <>
      <button ref={button} type="button" class="nyx-button" data-nyx={summary.state} aria-label={`${figure.name}: ${sentence}`} title={sentence} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <Sprite state={summary.state} figure={figure} size={32} />
        {queue.length > 0 && <span class="nyx-count num">{queue.length}</span>}
      </button>
      {/* Ins <body>: die Kopfzeile ist ein eigener Stapelkontext (sticky, z-index 10) — darin läge das Blatt unter dem Dock. */}
      {open &&
        createPortal(
          <Sheet open onClose={() => setOpen(false)} label={figure.name} class="nyx-sheet">
            <NyxPanel
              children={details?.(() => setOpen(false))}
              online={online}
              sessions={sessions}
              approvals={approvals}
              onChanged={onChanged}
              onOpen={(id, host) => {
                setOpen(false);
                openInApp(nyxFrame.shell, id, host);
              }}
              actions={
                <>
                  <Button aria-label={t("common.close")} title={t("common.close")} onClick={() => setOpen(false)}>
                    ✕
                  </Button>
                  <nyxFrame.DetachButton target={{ kind: "nyx" }} label={figure.name} onDetached={() => setOpen(false)} />
                </>
              }
            />
          </Sheet>,
          document.body,
        )}
    </>
  );
}

/** Nyx als eigenes Fenster, aus demselben Hub-Stand wie die Übersicht; der Weg in die Session öffnet ein Session-Fenster. */
export function NyxWindow() {
  const nyxFrame = useNyxFrame();
  const { sessions, approvals, connected } = nyxFrame.hub.useStatus();
  return (
    <div class="nyx-window">
      <NyxPanel
        online={connected}
        sessions={sessions}
        approvals={approvals}
        onChanged={nyxFrame.hub.refresh}
        onOpen={(sessionId, hostId) => void nyxFrame.openPopout({ kind: "session", sessionId, ...(hostId ? { hostId } : {}) })}
      />
    </div>
  );
}
