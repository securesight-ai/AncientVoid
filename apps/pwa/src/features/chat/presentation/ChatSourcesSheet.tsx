import type { ComponentChildren } from "preact";
import type { ChatSource } from "../domain/sources.ts";
import type { Quellstand } from "../application/quellenvorrat.ts";
import { tChat } from "../i18n.ts";

/**
 * Chat-Fassade WP4 — die Quellenliste.
 *
 * Zwei Herkünfte, bewusst getrennt: die **Links aus der Antwort** (bestehen, unverändert) und die
 * aus den Werkzeugschritten erkannten Quellen (Plan Punkt 3). Für die erkannten gilt: sie sind eine
 * Erkennung, keine Vollständigkeitszusage, und ein Pfad außerhalb freigegebener Ordner wird genannt,
 * aber nicht geöffnet.
 */
function Abschnitt({ titel, kinder }: { titel: string; kinder: ComponentChildren[] }) {
  if (kinder.length === 0) return null;
  return (
    <div class="chat-source-group">
      <span class="chat-source-group-title">{titel}</span>
      <ul class="chat-source-list">{kinder}</ul>
    </div>
  );
}

export function ChatSourcesSheet({
  sources,
  belege,
  dateiHref,
  onClose,
}: {
  sources: ChatSource[];
  belege?: Quellstand;
  /** Der vorhandene Datei-Betrachter der Fläche — nur für Pfade in freigegebenen Ordnern. */
  dateiHref?: (pfad: string) => string;
  onClose(): void;
}) {
  const geoeffnet = belege?.quelle?.netz.filter((n) => n.grund === "geoeffnet") ?? [];
  const treffer = belege?.quelle?.netz.filter((n) => n.grund === "suchtreffer") ?? [];
  const pfade = belege?.quelle?.unterlagen ?? [];
  return (
    <section class="chat-sheet chat-sheet-sources" aria-label={tChat("chat.sources")}>
      <div class="chat-sheet-head">
        <span class="chat-sheet-label">{tChat("chat.sources")}</span>
        <button class="chat-sheet-close" type="button" onClick={() => onClose()}>
          ✕
        </button>
      </div>
      {belege?.laedt ? <p class="chat-sheet-empty">{tChat("chat.sources_laedt")}</p> : null}
      {belege?.fehler ? <p class="chat-sheet-empty">{tChat("chat.sources_fehler")}</p> : null}
      {belege?.quelle ? <p class="chat-sheet-note">{tChat("chat.sources_hinweis")}</p> : null}
      <Abschnitt
        titel={tChat("chat.sources_netz_geoeffnet")}
        kinder={geoeffnet.map((quelle) => (
          <li key={quelle.url} class="chat-source-row">
            <a class="chat-source-link" href={quelle.url} title={quelle.url} target="_blank" rel="noreferrer noopener">
              <span class="chat-source-title">{quelle.titel || quelle.domain}</span>
              <span class="chat-source-host">{quelle.domain}</span>
            </a>
          </li>
        ))}
      />
      <Abschnitt
        titel={tChat("chat.sources_netz_treffer")}
        kinder={treffer.map((quelle) => (
          <li key={quelle.url} class="chat-source-row">
            <a class="chat-source-link" href={quelle.url} title={quelle.url} target="_blank" rel="noreferrer noopener">
              <span class="chat-source-title">{quelle.titel || quelle.domain}</span>
              <span class="chat-source-host">{quelle.domain}</span>
            </a>
          </li>
        ))}
      />
      <Abschnitt
        titel={tChat("chat.sources_unterlagen")}
        kinder={pfade.map((quelle) => (
          <li key={quelle.pfad} class="chat-source-row">
            {quelle.offnenErlaubt && dateiHref ? (
              <a class="chat-source-link" href={dateiHref(quelle.pfad)} title={quelle.pfad}>
                <span class="chat-source-title">{quelle.name}</span>
              </a>
            ) : (
              <span class="chat-source-plain" title={quelle.pfad}>{quelle.name}</span>
            )}
          </li>
        ))}
      />
      {sources.length === 0 && !belege?.quelle ? (
        <p class="chat-sheet-empty">{tChat("chat.sources_empty")}</p>
      ) : (
        <Abschnitt
          titel={tChat("chat.sources_aus_antwort")}
          kinder={sources.map((source) => (
            <li key={source.url} class="chat-source-row">
              <a class="chat-source-link" href={source.url} title={source.url} target="_blank" rel="noreferrer noopener">
                <span class="chat-source-title">{source.label}</span>
                <span class="chat-source-host">{source.host}</span>
              </a>
            </li>
          ))}
        />
      )}
    </section>
  );
}
