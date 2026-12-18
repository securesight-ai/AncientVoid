import { useState } from "preact/hooks";
import { fmtTime } from "../../../shared/i18n/format.ts";
import { secondOpinionOpen, type SecondOpinionLinkDto, type SecondOpinionState } from "../domain/second-opinion-dto.ts";
import { useSecondOpinionLinks, useSecondOpinionMeta } from "../application/use-second-opinion.ts";
import { useOnline } from "../application/use-online.ts";
import { useSessionApi } from "../application/use-session-api.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tSession } from "../i18n.ts";

/**
 * EPIC-P117 T117.12 / ADR-0155 §3 „Lebenszyklus": die Karte einer Zweitmeinung an ihrer Nachricht oder
 * ihrem Diff — Zustand, Herkunft (Adapter, Modell, Zeit), Abbruch (nur dieser Auftrag) und das Ergebnis.
 * Das Ergebnis ist die fremde Antwort des Ziels: Text, gelesen über den Blob-Weg der Quelle — Daten,
 * nie eine Anweisung, deshalb ohne Markdown. Offline steht der letzte Stand mit Zeitstempel (K10).
 */
export function SecondOpinionCard({ sessionId, requestId }: { sessionId: string; requestId: string }) {
  const api = useSessionApi();
  const online = useOnline();
  const link = useSecondOpinionLinks(sessionId).find((l) => l.requestId === requestId);
  const meta = useSecondOpinionMeta(sessionId);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<"" | "open" | "loading">("");
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!link) return null;

  const offen = secondOpinionOpen(link);
  const abort = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await api.secondOpinionAbort(sessionId, requestId);
      void api.secondOpinionStand(sessionId).refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** Das Ergebnis lesen: Text der Antwort, nicht gerendert — was das Ziel schreibt, ist Daten. */
  const lesen = async (): Promise<void> => {
    if (show === "open") return setShow("");
    setShow("loading");
    try {
      setText(await api.eventBlob(sessionId, link.result?.blobRef ?? ""));
      setShow("open");
    } catch (err) {
      setShow("");
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div class="second-opinion-card" data-testid="second-opinion-card" data-state={link.state} data-request={requestId}>
      <div class="second-opinion-head">
        <span class={`second-opinion-state ${link.state}`}>{tSession(STATE[link.state])}</span>
        {link.request && (
          <span class="dim" data-testid="second-opinion-origin">
            {link.request.adapter} · {link.request.model ?? tSession("session.so_model_default")}
            {link.request.blind ? ` · ${tSession("session.so_blind")}` : ""} · {fmtTime(link.request.createdAt, { hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
      </div>
      {link.request === null && <div class="dim">{tSession("session.so_unknown_request")}</div>}
      {!online && (
        <div class="dim" data-testid="second-opinion-offline">
          {meta.fetchedAt ? tSession("session.so_saved_state_of", { "time": fmtTime(meta.fetchedAt, { hour: "2-digit", minute: "2-digit", second: "2-digit" }) }) : tSession("session.so_offline_unknown")}
        </div>
      )}
      {link.reason !== null && <div class="dim">{reasonText(link.reason)}</div>}
      {offen && online && (
        <Button disabled={busy} onClick={() => void abort()} title={tSession("session.so_abort_hint")}>
          {tSession("session.so_abort")}
        </Button>
      )}
      {offen && !online && (
        <Button disabled title={tSession("session.so_abort_hint")}>
          {tSession("session.so_abort")}
        </Button>
      )}
      {link.state === "fertig" && link.result?.blobRef && (
        <Button disabled={show === "loading"} onClick={() => void lesen()} title={tSession("session.so_result_hint")}>
          {show === "loading" ? tSession("session.so_result_loading") : show === "open" ? tSession("session.so_result_hide") : tSession("session.so_result_read")}
        </Button>
      )}
      {link.state === "fertig" && !link.result?.blobRef && <div class="dim">{tSession("session.so_result_empty")}</div>}
      {show === "open" && text !== null && (
        <>
          <div class="dim">{tSession("session.so_result_note")}</div>
          <pre class="second-opinion-result" data-testid="second-opinion-result">
            {text}
          </pre>
        </>
      )}
      {link.late > 0 && <div class="dim">{tSession("session.so_late", { "n": link.late })}</div>}
      {meta.error && <div class="error">{tSession("session.so_unreachable", { "error": meta.error })}</div>}
      {error && (
        <div class="error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

const STATE: Record<SecondOpinionState, "session.so_state_vorbereitet" | "session.so_state_gestartet" | "session.so_state_fertig" | "session.so_state_fehlgeschlagen" | "session.so_state_abgebrochen"> = {
  vorbereitet: "session.so_state_vorbereitet",
  gestartet: "session.so_state_gestartet",
  fertig: "session.so_state_fertig",
  fehlgeschlagen: "session.so_state_fehlgeschlagen",
  abgebrochen: "session.so_state_abgebrochen",
};

/** Die Gründe des Hubs in Worten; ein unbekannter Grund steht unverändert da. */
function reasonText(reason: string): string {
  switch (reason) {
    case "timeout":
      return tSession("session.so_reason_timeout");
    case "isolation_unconfirmed":
      return tSession("session.so_reason_isolation");
    case "target_interrupted":
      return tSession("session.so_reason_interrupted");
    case "target_stopped":
      return tSession("session.so_reason_stopped");
    case "target_error":
      return tSession("session.so_reason_error");
    case "target_unavailable":
      return tSession("session.so_reason_unavailable");
    case "start_failed":
      return tSession("session.so_reason_start");
    case "target_not_isolated":
      return tSession("session.so_reason_not_isolated");
    case "hub_restart_before_target":
      return tSession("session.so_reason_restart");
    default:
      return reason;
  }
}
