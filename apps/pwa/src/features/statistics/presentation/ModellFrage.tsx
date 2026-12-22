import { t } from "../../../shared/i18n/index.ts";
import { Card } from "../../../shared/ui/index.ts";
import { useModellFrage } from "../application/use-modell-frage.ts";
import { tStatistics } from "../i18n.ts";

/**
 * BUG-0258: das gebundene Modell direkt im Inferenz-Tab befragen — die
 * manuelle Anbindung (Settings) wird hier sichtbar und liefert Antworten.
 * Ohne Anbindung nennt der Kasten den Weg zu den Einstellungen (fail loud).
 */
export function ModellFrage() {
  const { status, frage, setFrage, busy, antwort, fehler, stellen } = useModellFrage();

  return (
    <Card aria-label={tStatistics("statistics.ask.title")} class="inference-ask">
      <strong>{tStatistics("statistics.ask.title")}</strong>
      {status?.bound ? (
        <p class="inference-hinweis">
          {status.model}
          {status.probe && !status.probe.ok ? ` · ${status.probe.detail ?? ""}` : ""}
        </p>
      ) : (
        <p class="inference-hinweis">{t("inference.settings.unbound")} — {t("inference.settings.title")}</p>
      )}
      <div class="inference-ask-form">
        <textarea data-testid="inference-ask-text" rows={2} placeholder={tStatistics("statistics.ask.placeholder")} value={frage} onInput={(e) => setFrage((e.target as HTMLTextAreaElement).value)} />
        <button type="button" data-testid="inference-ask-send" disabled={busy || !frage.trim() || !status?.bound} onClick={() => void stellen()}>
          {busy ? "…" : tStatistics("statistics.ask.button")}
        </button>
      </div>
      {fehler && <p role="status" class="inference-fehler">{fehler}</p>}
      {antwort && (
        <div data-testid="inference-ask-answer">
          <p class="inference-hinweis">{tStatistics("statistics.ask.model", { model: antwort.model, ms: String(antwort.ms) })}</p>
          <p class="inference-ask-text">{antwort.answer}</p>
        </div>
      )}
    </Card>
  );
}
