/**
 * EPIC-P104 (ADR-0147): Mirror des Contracts `mediaEmbedUrl` — die PWA darf nicht
 * auf Contracts-Logik zugreifen (kein zod, keine Hub-Internas), also liegt der
 * reine Teil hier kopiert (AGENTS §7). Geändert wird beides immer zusammen —
 * die Tests in Contracts und PWA prüfen beide Zweige.
 */
const EMBED_TYPES = ["album", "track", "playlist"] as const;
const EMBED_PROVIDERS: Record<string, { hosts: string[]; build: (type: string, id: string) => string }> = {
  deezer: { hosts: ["www.deezer.com", "deezer.com"], build: (type, id) => `https://widget.deezer.com/widget/dark/${type}/${id}` },
  spotify: { hosts: ["open.spotify.com", "spotify.link"], build: (type, id) => `https://open.spotify.com/embed/${type}/${id}` },
};

export function mediaEmbedUrl(providerId: string, rawUrl: string): string | null {
  const provider = EMBED_PROVIDERS[providerId];
  if (!provider) return null;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !provider.hosts.includes(url.hostname)) return null;
  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.length !== 2) return null;
  const [type, id] = segments as [(typeof EMBED_TYPES)[number], string];
  if (!EMBED_TYPES.includes(type) || !/^[A-Za-z0-9]{5,}$/.test(id)) return null;
  return provider.build(type, id);
}
