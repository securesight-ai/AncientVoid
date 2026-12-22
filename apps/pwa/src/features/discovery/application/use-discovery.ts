import { useEffect, useState } from "preact/hooks";
import { useDiscoveryFrame } from "./frame-context.ts";
import type { DiscoveredSession, DiscoveryOpenedSession } from "./ports.ts";

const PAGE = 50;
const SEARCH_DEBOUNCE_MS = 300;

/** Die gefundenen Sessions: seitenweise vom Hub, Suche, Öffnen, Übernehmen und Spiegeln. */
export function useDiscovery(query: string, onOpen: (session: DiscoveryOpenedSession) => void) {
  const { api } = useDiscoveryFrame();
  const [items, setItems] = useState<DiscoveredSession[] | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // ADR-0041: only a registered adapter can continue a found session.
  const [registered, setRegistered] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    api
      .adapters()
      .then((list) => setRegistered(new Set(list.map((a) => a.id))))
      .catch(() => setRegistered(null));
  }, []);

  const load = async (from: number, q = query) => {
    setBusy(true);
    try {
      const page = await api.discovery(from, PAGE, q.trim() ? { q: q.trim() } : {});
      setItems((prev) => (from === 0 ? page.items : [...(prev ?? []), ...page.items]));
      setCursor(page.nextCursor);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Laden fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  // ADR-0040: the hub searches before it pages — a hit on page 9 is found, too.
  useEffect(() => {
    const handle = setTimeout(() => void load(0, query), items === null ? 0 : SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query]);

  const open = async (id: string) => {
    try {
      onOpen(await api.session(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Session nicht gefunden");
    }
  };

  /** Adoption (ADR-0011): hub-managed continuation of an observed session.
   * A subagent transcript is not continuable itself — its parent run is
   * (the subagent's work is part of that conversation). */
  const adopt = async (item: DiscoveredSession, asCopy: boolean) => {
    const native = item.parentSessionId ?? item.nativeSessionId;
    if (!native) return;
    setBusy(true);
    try {
      const record = await api.createSession({
        adapter: item.adapter,
        project: item.project,
        adoptNativeSessionId: native,
        ...(asCopy ? { adoptFork: true } : {}),
        ...(item.title ? { title: item.title } : {}),
      });
      onOpen(record);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Übernehmen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  /** Read-only mirror (ADR-0011 Erweiterung): show an observed opencode
   * session's chat exactly as it happened — nothing is started or taken
   * over; it keeps updating while open. */
  const mirror = async (item: DiscoveredSession) => {
    if (!item.nativeSessionId) return;
    setBusy(true);
    try {
      const record = await api.createSession({
        adapter: item.adapter,
        project: item.project,
        mirrorNativeSessionId: item.nativeSessionId,
      });
      onOpen(record);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Spiegeln fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  return { items, cursor, error, busy, registered, load, open, adopt, mirror };
}
