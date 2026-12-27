import { newInputId, steerRejectText } from "../../../shared/session/device.ts";

import { remoteHost } from "../../../shared/session/host.ts";

import { type AttachmentRecord, type SessionRecord } from "../domain/session-dto.ts";

import { type HarnessFeatures } from "../domain/hub-dto.ts";

import type { OwnTurnChoice } from "../domain/turns.ts";
import type { SourceRef } from "./shell-kit.ts";
import { useEffect, useRef, useState } from "preact/hooks";

import { useDraft } from "./draft.ts";

import type { SlashCommand } from "./composer-facade.ts";
import type { SessionAwareApi } from "./ports.ts";
import { tSession } from "../i18n.ts";
import { shellCommandOf } from "@ancientvoid/contracts";
import { useSessionFrame } from "./frame-context.ts";


type Api = SessionAwareApi;

function statusOf(err: unknown): number | undefined {
  return typeof err === "object" && err !== null && "status" in err && typeof err.status === "number" ? err.status : undefined;
}

/** EPIC-P126: der Satz zur abgelehnten Route — Konto, Stand des Rechners, sonst der Text des Hubs. */
function shellRejectText(err: unknown): string {
  const status = statusOf(err);
  if (status === 403) return tSession("session.shell_refused");
  if (status === 404) return tSession("session.shell_unknown_host");
  return err instanceof Error ? err.message : String(err);
}

export function useReply(opts: {
  api: Api;
  session: SessionRecord;
  online: boolean;
  setPromptVerlaufTick: (fn: (n: number) => number) => void;
  setQueueTick: (fn: (n: number) => number) => void;
  setFeatures: (v: HarnessFeatures | null) => void;
  setAdapterResume: (
    v: { argv: string[]; ref: "native" | "token"; hub?: true } | undefined,
  ) => void;
  setReportNumbersReal: (v: boolean) => void;
  setContextWindow: (v: number | null) => void;
  /** EPIC-P117: der letzte bekannte Seq des Stroms — gelesen, bevor eine Nachricht abgeht. */
  lastSeqRef: { current: number };
  /** EPIC-P117 (ADR-0155 §2): die Einmalwahl dieses Geräts, deren Echo `session.steer.model` noch aussteht. */
  setOwnTurnChoice: (choice: OwnTurnChoice | null) => void;
}) {
  const sessionFrame = useSessionFrame();
  const {
    api,
    session,
    setPromptVerlaufTick,
    setQueueTick,
    setFeatures,
    setAdapterResume,
    setReportNumbersReal,
    setContextWindow,
    lastSeqRef,
    setOwnTurnChoice,
  } = opts;

  const [steerSupported, setSteerSupported] = useState(false);
  /** ADR-0085: nimmt der Adapter Eingaben mitten im laufenden Zug an (Pi, live). */
  const [midTurnInput, setMidTurnInput] = useState(false);
  // ADR-0085: läuft ein Zug, entscheidet diese Wahl, was der Senden-Knopf tut —
  // "vormerken (am Zugende)" oder "jetzt lenken". Der Hub kann beides; die Wahl bleibt
  // über Neuladen hinweg erhalten, weil sie eine Gewohnheit des Nutzers ist.
  const [delivery, setDelivery] = useState<"queue" | "now">(() =>
    sessionFrame.device.loadQueueDelivery(),
  );
  const chooseDelivery = (mode: "queue" | "now") => {
    setDelivery(mode);
    sessionFrame.device.saveQueueDelivery(mode);
  };
  /** T7.5: an observer (clip) cannot stop the harness — only stop watching. */
  const [observerOnly, setObserverOnly] = useState(false);
  /** BUG-0061: the hub's per-registration enhance support (undefined =
   * older hub, the composer falls back to its id set). */
  const [adapterEnhance, setAdapterEnhance] = useState<boolean | undefined>(
    undefined,
  );
  // ADR-0042: die gemeldeten Slash-Commands des Adapters fürs Antwortfeld.
  const [adapterCommands, setAdapterCommands] = useState<
    readonly SlashCommand[] | undefined
  >(undefined);
  // T7.10: files and images for the next reply.
  const [replyAttachments, setReplyAttachments] = useState<AttachmentRecord[]>(
    [],
  );
  const [reply, setReply] = useState("");
  // EPIC-P117 (ADR-0155 §2): die vorbereitete Einmalwahl — leer = die dauerhafte Wahl der Session.
  // Gerätezustand wie `delivery`; nach der Annahme weg (PM117-1), bei Ablehnung bleibt sie.
  const [turnModel, setTurnModel] = useState("");
  // T8.4: the reply is a draft on this device and on the hub (ADR-0025).
  // EPIC-P10.5: a video result handed to this session (Medien → „In Session verwenden“).
  const [handedOver] = useState(() => sessionFrame.device.takeHandOver(session.id));
  const draft = useDraft({
    api,
    hostKey: remoteHost(session.hostId) ?? "local",
    sessionId: session.id,
    text: reply,
    setText: setReply,
    attachments: replyAttachments,
    setAttachments: setReplyAttachments,
    pending: handedOver,
  });
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState("");
  // Same text sent again after a failure keeps its input id (BUG-0016). Mit anderer Einmalwahl ist es
  // eine andere Anfrage: der Hub hasht Text, Anhänge und Modell (ADR-0155 §2) — dieselbe Id hieße Konflikt.
  const pendingInput = useRef<{ text: string; id: string; model: string } | null>(null);
  // T5.5: another device holds the writer lease — offer to take it over.
  const [leaseHeld, setLeaseHeld] = useState(false);
  const [suggestingFocus, setSuggestingFocus] = useState(false);

  useEffect(() => {
    let alive = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = () =>
      api
        .adapters()
        .then((adapters) => {
          if (!alive) return;
          const info = adapters.find((a) => a.id === session.adapter);
          // Honest per-adapter check, not a blanket "always show a reply
          // box": an adapter without capabilities.steer gets no reply field
          // at all rather than one that would silently fail every time.
          setSteerSupported(
            info?.capabilities.features?.followUp ??
              info?.capabilities.steer ??
              false,
          );
          setMidTurnInput(
            (info?.capabilities.midTurnInput ?? false) ||
              (info?.capabilities.promptDelivery ?? "live") === "live",
          );
          setObserverOnly(
            info?.capabilities.features
              ? !info.capabilities.features.followUp &&
                  !info.capabilities.features.interrupt
              : false,
          );
          setFeatures(info?.capabilities.features ?? null);
          setReportNumbersReal(info?.capabilities.cost ?? false);
          setAdapterEnhance(
            typeof info?.enhance === "boolean" ? info.enhance : undefined,
          );
          setAdapterResume(info?.capabilities.resume);
          setAdapterCommands(info?.capabilities.commands);
          setContextWindow(
            typeof info?.capabilities.contextWindowTokens === "number"
              ? info.capabilities.contextWindowTokens
              : null,
          );
        })
        .catch(() => {
          if (!alive) return;
          setSteerSupported(false);
          setMidTurnInput(false);
          setReportNumbersReal(false);
          // BUG-0022: the hub was unreachable while opening — ask again
          // instead of hiding the reply field until a reload.
          retry = setTimeout(() => void load(), 3000);
        });
    void load();
    return () => {
      alive = false;
      clearTimeout(retry);
    };
  }, [
    session.adapter,
    api,
    setFeatures,
    setAdapterResume,
    setReportNumbersReal,
    setContextWindow,
  ]);

  const sendText = async (
    text: string,
    takeover = false,
    queue?: boolean,
    submittedSources: SourceRef[] = [],
    /** EPIC-P117: die Einmalwahl für genau diesen Zug — leer = die dauerhafte Wahl der Session. */
    model = "",
  ) => {
    if (!text.trim() && replyAttachments.length === 0) return;
    setReplyBusy(true);
    setReplyError("");
    setLeaseHeld(false);
    try {
      if (pendingInput.current?.text !== text || pendingInput.current.model !== model)
        pendingInput.current = { text, id: newInputId(), model };
      const ids = replyAttachments.map((a) => a.id);
      const afterSeq = lastSeqRef.current;
      const ack = await api.steer(
        session.id,
        { kind: "prompt", text, ...(ids.length ? { attachmentIds: ids } : {}), ...(model ? { model } : {}) },
        pendingInput.current.id,
        takeover,
        queue,
      );
      if (ack.ok) {
        // ADR-0104: die eigene Eingabe in den Geräte-Ring — was der Nutzer tippte,
        // nicht der angehängte Quellenblock (sonst wiederholt ↑ halbe Kataloge).
        const eigenerText = (reply.trim() ? reply : text).trim();
        if (eigenerText) {
          sessionFrame.composer.verlaufErweitern(session.id, eigenerText);
          setPromptVerlaufTick((n) => n + 1);
        }
        if (queue || ack.detail === "queued") setQueueTick((t) => t + 1);
        pendingInput.current = null;
        setReply("");
        setReplyAttachments([]);
        void draft.clear();
        sessionFrame.shell.consumeSources(session.id, submittedSources);
        // PM117-1: die vorbereitete Wahl galt für genau diese Nachricht — sie hängt nicht an der Eingabe.
        // Eine Wiederholung mit bekannter Id ("duplicate input ignored") schickt nichts Neues und hat kein Echo.
        setOwnTurnChoice(model && ack.detail !== "duplicate input ignored" ? { model, text, afterSeq } : null);
        if (model) setTurnModel("");
      } else {
        setLeaseHeld(ack.detail === "writer lease held");
        if (ack.detail === "revision conflict") pendingInput.current = null;
        setReplyError(steerRejectText(ack.detail));
      }
    } catch (err) {
      setReplyError(
        err instanceof Error ? err.message : tSession("session.answer_failed"),
      );
    } finally {
      setReplyBusy(false);
    }
  };

  /** EPIC-P126 (ADR-0168): „!“ am Anfang ist ein Befehl im Arbeitsordner der Session — er geht nie an den Agenten. */
  const runShell = async (command: string) => {
    if (!command.trim()) return setReplyError(tSession("session.shell_empty"));
    if (replyAttachments.length > 0) return setReplyError(tSession("session.shell_attachments"));
    setReplyBusy(true);
    setReplyError("");
    try {
      await api.shell(session.id, command);
      // ADR-0104 wie beim Prompt: die eigene Eingabe in den Geräte-Ring.
      sessionFrame.composer.verlaufErweitern(session.id, `! ${command}`);
      setPromptVerlaufTick((n) => n + 1);
      setReply("");
      void draft.clear();
      // Die Karte kommt über den Strom (shell.run); ein fertig laufender Zug braucht einen Lesestoß.
      setQueueTick((t) => t + 1);
    } catch (err) {
      setReplyError(shellRejectText(err));
    } finally {
      setReplyBusy(false);
    }
  };

  const sendReply = (takeover = false, queue?: boolean) => {
    const befehl = shellCommandOf(reply);
    if (befehl !== null) return runShell(befehl);
    // EPIC-P43.5 T43.5-1: Quellenchips wandern als markierter Block in den
    // Prompt — dieselbe Form wie die Vorschau im Composer, danach verbraucht.
    const sources = sessionFrame.shell.sourcesOf(session.id);
    if (sources.length === 0) return sendText(reply, takeover, queue, [], turnModel);
    const text = `${reply}${reply.trim() ? "\n\n" : ""}${sessionFrame.shell.sourcesBlock(sources)}`;
    return sendText(text, takeover, queue, sources, turnModel);
  };

  /** Einen Fokus vorschlagen lassen; der neue Stand der Session geht an `onUpdated`, ein Fehler in die Antwortzeile. */
  const suggestFocus = async (onUpdated: (record: SessionRecord) => void): Promise<void> => {
    setSuggestingFocus(true);
    setReplyError("");
    let updated: SessionRecord | null = null;
    try {
      updated = await api.suggestFocus(session.id);
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : tSession("session.rename_failed"));
    } finally {
      setSuggestingFocus(false);
    }
    if (updated) onUpdated(updated);
  };

  const stop = async () => {
    try {
      const ack = await api.stopSession(session.id);
      if (!ack.ok) setReplyError(tSession("session.stop_failed"));
    } catch (err) {
      setReplyError(
        err instanceof Error ? err.message : tSession("session.stop_failed"),
      );
    }
  };

  /** EPIC-P15 T15.3: Pause — hält den laufenden Zug an, die Session bleibt fortsetzbar. */
  const pause = async () => {
    try {
      const ack = await api.steer(session.id, { kind: "park" });
      if (!ack.ok) setReplyError(steerRejectText(ack.detail));
    } catch (err) {
      setReplyError(
        err instanceof Error ? err.message : tSession("session.pause_failed"),
      );
    }
  };

  return {
    reply,
    setReply,
    replyBusy,
    replyError,
    setReplyError,
    replyAttachments,
    setReplyAttachments,
    midTurnInput,
    delivery,
    chooseDelivery,
    leaseHeld,
    setLeaseHeld,
    steerSupported,
    observerOnly,
    adapterEnhance,
    adapterCommands,
    suggestingFocus,
    draft,
    turnModel,
    setTurnModel,
    sendText,
    sendReply,
    suggestFocus,
    stop,
    pause,
    showReply: steerSupported,
  };
}
