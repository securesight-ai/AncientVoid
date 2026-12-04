import { t } from "../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { Card } from "../../shared/ui/index.ts";
import type { MediaTab } from "../../shared/api.ts";

/**
 * EPIC-P104 (ADR-0147): Tab Streaming — Deezer und Spotify als eingebettete
 * offizielle Flächen (ADR-0147: bewusst Embed, Deezer hat keinen cliamp-Provider).
 * Login kann dem Browser abhandenkommen (PM104-2) — darum zeigt jede Fläche
 * dauerhaft die Zeile mit „extern öffnen"; der Lade-Hinweis bleibt, solange der
 * iframe nicht durchläuft. Der Test prüft die pure Karte.
 */
export interface EmbedProvider {
  id: string;
  label: string;
  embedUrl: string;
  externalUrl: string;
}

export function EmbedCard({ provider, loaded, onLoad }: { provider: EmbedProvider; loaded: boolean; onLoad?: () => void }) {
  return (
    <Card padding="none" class="media-embed">
      <iframe title={provider.label} src={provider.embedUrl} loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups" onLoad={onLoad} />
      <div class="media-embed-footer">
        {!loaded && <span class="reply-error">{t("media.not_loaded")}</span>}
        <a href={provider.externalUrl} target="_blank" rel="noopener">
          {t("media.open_external")}
        </a>
      </div>
    </Card>
  );
}

function StreamingCard({ provider }: { provider: EmbedProvider }) {
  const [loaded, setLoaded] = useState(false);
  return <EmbedCard provider={provider} loaded={loaded} onLoad={() => setLoaded(true)} />;
}

export function StreamingTab({ tab }: { tab: MediaTab }) {
  const providers = tab.embedProviders ?? [];
  return (
    <div class="media-streaming">
      {providers.map((p) => (
        <StreamingCard key={p.id} provider={p} />
      ))}
    </div>
  );
}
