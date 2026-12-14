import { Button } from "../../../shared/ui/index.ts";
import { ago } from "../domain/ago.ts";
import type { ReplaySummary } from "../application/ports.ts";

export function ShelfVoiceList(props: {
  aufnahmen: ReplaySummary[];
  voiceBusy: boolean;
  onNeu: (aufnahme: ReplaySummary) => void;
  onWeg: (aufnahme: ReplaySummary) => void;
}) {
  if (props.aufnahmen.length === 0) return null;
  return (
    <div class="shelf-voices">
      <p class="shelf-sub" data-testid="shelf-voice-sub">
        {/* i18n-ignore: ADR-0092-Nachtrag — Sprachnachrichten-Abschnitt, t()-Welle steht aus */}
        Sprachnachrichten — neu erkennen, solange sie da sind (die drei neuesten, höchstens 12 MB)
      </p>
      <ul class="shelf-list" data-testid="shelf-voice">
        {props.aufnahmen.map((aufnahme) => (
          <li class="shelf-row" data-testid="shelf-voice-row" key={aufnahme.id}>
            <span class="shelf-step" aria-hidden="true">
              <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
              </svg>
            </span>
            <div class="shelf-body">
              <p class="shelf-text shelf-caption">
                {/* i18n-ignore: ADR-0092-Nachtrag — Sprachnachricht-Zeile, t()-Welle steht aus */}
                Sprachnachricht · {aufnahme.seconds} s{aufnahme.failed ? " · Erkennung fehlgeschlagen" : ""}
              </p>
              <div class="shelf-meta">
                {/* i18n-ignore: ADR-0092-Nachtrag — Herkunftslabel wie SHELF_ORIGIN_LABEL, t()-Welle steht aus */}
                <span class="shelf-origin">Diktat</span>
                <span class="dim">{ago(new Date(aufnahme.at).toISOString())}</span>
              </div>
              <div class="shelf-actions">
                {/* i18n-ignore: ADR-0092-Nachtrag — Aktion der Sprachnachricht, t()-Welle steht aus */}
                <Button size="sm" data-testid="shelf-voice-run" disabled={props.voiceBusy} onClick={() => props.onNeu(aufnahme)}>neu erkennen</Button>
                <span class="shelf-dot" aria-hidden="true">·</span>
                {/* i18n-ignore: ADR-0092-Nachtrag — Aktion der Sprachnachricht, t()-Welle steht aus */}
                <button type="button" class="link-btn shelf-drop" data-testid="shelf-voice-drop" onClick={() => props.onWeg(aufnahme)}>weg</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
