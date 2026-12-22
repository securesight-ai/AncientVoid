import { useEffect, useState } from "preact/hooks";
import type { ExternalJobsResponse } from "@ancientvoid/contracts";
import { useAutomationsFrame, useClient } from "./frame-context.ts";

/** Auto-Jobs außerhalb des Hub-Schedulers: alle 30 s frisch; offline der gespeicherte Stand (K10). */
export function useExternalJobs(offline: boolean, cacheKey: string) {
  const client = useClient();
  const frame = useAutomationsFrame();
  const [data, setData] = useState<ExternalJobsResponse | null>(null);
  const [readError, setReadError] = useState("");

  useEffect(() => {
    let alive = true;
    let pending = false;
    const tick = async () => {
      if (pending || !alive) return;
      pending = true;
      try {
        const fresh = await client.externalJobs();
        if (!alive) return;
        setData(fresh);
        setReadError("");
        // Offline-Kopie am bestehenden Automations-Snapshot (K10, Version v2).
        const cached = cacheKey ? frame.cache.read(cacheKey) : null;
        if (cacheKey) frame.cache.write(cacheKey, { at: cached?.at ?? fresh.atUtc, list: cached?.list ?? [], histories: cached?.histories ?? [], external: fresh });
      } catch (err) {
        if (alive) setReadError(err instanceof Error ? err.message : "Abruf fehlgeschlagen");
      } finally {
        pending = false;
      }
    };
    // Offline: gespeicherten Stand zeigen, nicht gegen einen toten Host pollsen.
    if (offline && cacheKey) {
      const cached = frame.cache.read(cacheKey);
      if (cached?.external) setData(cached.external);
      return () => { alive = false; };
    }
    void tick();
    const timer = setInterval(tick, 30_000);
    return () => { alive = false; clearInterval(timer); };
  }, [client, frame, offline, cacheKey]);

  return { data, readError };
}
