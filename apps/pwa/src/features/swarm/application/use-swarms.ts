import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Swarm } from "@ancientvoid/contracts";
import { useSwarmFrame } from "./frame-context.ts";
import type { SwarmAdapterInfo, SwarmClient, SwarmProject } from "./ports.ts";

/** Der Client des Ausführungsrechners `host` (null = dieser Hub); stabil je Host. */
export function useSwarmClient(host: string | null): SwarmClient {
  const { api } = useSwarmFrame();
  return useMemo(() => api.forHost(host), [api, host]);
}

/**
 * Swarm-Liste eines Ausführungsrechners: Offlinekopie zuerst, danach alle 3 s frisch (K10). Erst der zweite
 * Fehlversuch in Folge gilt als Ausfall (BUG-0045-Muster). Aktionen ersetzen die betroffene Zeile sofort.
 */
export function useSwarms(hub: SwarmClient) {
  const frame = useSwarmFrame();
  const [swarms, setSwarms] = useState<Swarm[] | null>(null);
  const [adapters, setAdapters] = useState<SwarmAdapterInfo[]>([]);
  const [projects, setProjects] = useState<SwarmProject[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** K10: letzter erfolgreicher Stand + Offline-Erkennung (Navigator + zwei fehlgeschlagene Polls). */
  const [at, setAt] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const failedPolls = useRef(0);
  const [hostDown, setHostDown] = useState(false);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const cache = frame.cache;
    void cache.key(hub.swarmsScope).then((key) => {
      if (!alive) return;
      // K10: gespeicherter Stand sofort zeigen, dann online auffrischen.
      const cached = cache.read(key);
      if (cached) {
        setSwarms(cached.list);
        setAt(cached.at);
      }
      let pending = false;
      const tick = async () => {
        if (pending || !alive) return;
        pending = true;
        try {
          const list = await hub.swarmList();
          if (!alive) return;
          failedPolls.current = 0;
          setHostDown(false);
          setSwarms(list);
          const fetchedAt = new Date().toISOString();
          setAt(fetchedAt);
          setError("");
          cache.write(key, { at: fetchedAt, list });
        } catch (err) {
          if (!alive) return;
          failedPolls.current++;
          if (failedPolls.current >= 2) setHostDown(true);
          setError(err instanceof Error ? err.message : "Abruf fehlgeschlagen");
        } finally {
          pending = false;
        }
      };
      void tick();
      timer = setInterval(tick, 3000);
    }).catch((err) => {
      if (alive) setError(String(err));
    });
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [hub]);

  useEffect(() => {
    let alive = true;
    void hub.adapters().then((a) => alive && setAdapters(a)).catch(() => {});
    void hub.projects().then((p) => alive && setProjects(p.projects)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [hub]);

  const refresh = async () => {
    try {
      const list = await hub.swarmList();
      failedPolls.current = 0;
      setHostDown(false);
      const fetchedAt = new Date().toISOString();
      setAt(fetchedAt);
      setSwarms(list);
      void frame.cache.key(hub.swarmsScope).then((key) => frame.cache.write(key, { at: fetchedAt, list })).catch(() => {});
    } catch {
      // Der nächste Poll-Tick übernimmt es.
    }
  };

  const replace = (swarm: Swarm) => setSwarms((prev) => (prev ? prev.map((row) => (row.id === swarm.id ? swarm : row)) : prev));
  /** Eine Aktion mit busy-Anzeige; ein Fehler landet mit `fallback` in der Fehlerzeile. */
  const act = async (fallback: string, fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  return {
    swarms, adapters, projects, error, busy, at,
    offline: !online || hostDown,
    refresh,
    answer: (id: string, gateId: string, label: string) => act("Antwort fehlgeschlagen", async () => { replace(await hub.swarmAnswer(id, gateId, label)); }),
    stop: (id: string) => act("Abbruch fehlgeschlagen", async () => { replace(await hub.swarmCancel(id, "Vom Nutzer gestoppt")); }),
    /** `onDone(archived)` läuft nach Erfolg — archivierte Swarms verlassen die aktive Liste. */
    archive: (id: string, archived: boolean, onDone: (archived: boolean) => void) => act("Archivieren fehlgeschlagen", async () => {
      replace(await hub.swarmArchive(id, archived));
      onDone(archived);
    }),
    remove: (id: string, onDone: () => void) => act("Löschen fehlgeschlagen", async () => {
      await hub.swarmDelete(id);
      onDone();
      setSwarms((prev) => (prev ? prev.filter((row) => row.id !== id) : prev));
      void refresh();
    }),
  };
}
