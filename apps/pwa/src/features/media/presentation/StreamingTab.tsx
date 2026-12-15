import { useState } from "preact/hooks";
import { Button, Card } from "../../../shared/ui/index.ts";
import type { MediaTab } from "@ancientvoid/contracts";
import { mediaEmbedUrl } from "../domain/embed-url.ts";
import { tMedia } from "../i18n.ts";

/**
 * EPIC-P104 (ADR-0147): Tab Streaming — Deezer und Spotify auf den offiziellen
 * Embed-Pfaden (Praxis 04.12.: die Startseite ist bei beiden nicht einbettbar;
 * deezer.com wirft XFO, Spotify-CSP — eingebettet wird nur noch über
 * mediaEmbedUrl). Pro Karte
 * ein Feld für Album-/Track-/Playlist-Links; ohne passenden Link bleibt Hinweis
 * plus „extern öffnen" (PM104-2 — nie Leere). Der Test prüft die pure Karte.
 */
export interface EmbedProvider {
  id: string;
  label: string;
  embedUrl?: string;
  externalUrl: string;
}

export function EmbedCard({ provider, embedUrl, loaded, onLoad }: { provider: EmbedProvider; embedUrl?: string; loaded: boolean; onLoad?: () => void }) {
  return (
    <Card padding="none" class="media-embed">
      {embedUrl && <iframe title={provider.label} src={embedUrl} loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups" onLoad={onLoad} />}
      <div class="media-embed-footer">
        {!loaded && <span class="reply-error">{embedUrl ? tMedia("media.not_loaded") : tMedia("media.embed_no_embed")}</span>}
        <a href={provider.externalUrl} target="_blank" rel="noopener">
          {tMedia("media.open_external")}
        </a>
      </div>
    </Card>
  );
}

function StreamingCard({ provider }: { provider: EmbedProvider }) {
  const [embedUrl, setEmbedUrl] = useState<string | undefined>(provider.embedUrl);
  const [loaded, setLoaded] = useState(false);
  const [link, setLink] = useState("");
  return (
    <div class="media-embed-card">
      <form class="media-embed-form" onSubmit={(e) => { e.preventDefault(); setEmbedUrl(mediaEmbedUrl(provider.id, link.trim()) ?? undefined); setLoaded(false); }}>
        <input type="url" aria-label={tMedia("media.embed_link_label")} value={link} onInput={(e) => setLink((e.target as HTMLInputElement).value)} />
        <Button type="submit">{tMedia("media.embed_show")}</Button>
      </form>
      <EmbedCard provider={provider} embedUrl={embedUrl} loaded={loaded} onLoad={() => setLoaded(true)} />
    </div>
  );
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
