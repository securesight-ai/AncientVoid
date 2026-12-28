/**
 * EPIC-P95 T95.5: lädt für jede lokale Engine den Stromverlauf ihres Rechners (24 h für das 5-h-Fenster, 7 d) und
 * gibt je Engine die fertigen Angaben. Jeder Rechner wird einmal gelesen, auch wenn mehrere Engines auf ihm laufen.
 * Fällt ein Abruf aus, bleibt der letzte Stand stehen (K10).
 */
import { useCallback, useEffect, useState } from "preact/hooks";
import type { InferenceSourceEntry } from "@ancientvoid/contracts";
import { engineHost, type PowerHost } from "../domain/engine-power.ts";
import { enginePowerFacts, type EnginePower } from "./engine-power-facts.ts";
import { useStatusFrame } from "./frame-context.ts";
import type { ProviderFact } from "./provider-facts.ts";

type Loaded = { hosts: PowerHost[] | null; byHost: Record<string, EnginePower> };

export function useEnginePower(engines: readonly InferenceSourceEntry[], round: number): (engineId: string, now: number) => ProviderFact[] {
  const { api } = useStatusFrame();
  const [loaded, setLoaded] = useState<Loaded>({ hosts: null, byHost: {} });
  const urls = engines.map((e) => `${e.id}\t${e.url ?? ""}`).join("\n");

  useEffect(() => {
    if (!urls) return;
    let current = true;
    void (async () => {
      const report = await api.hosts().catch(() => null);
      if (!current || !report) return;
      const hosts = report.hosts.map(({ id, label, kind }) => ({ id, label, kind }));
      setLoaded((prev) => ({ ...prev, hosts }));
      const wanted = new Map<string, PowerHost>();
      for (const e of engines) {
        const host = engineHost(e.url, hosts);
        if (host) wanted.set(host.id, host);
      }
      for (const host of wanted.values()) {
        const [day, week] = await Promise.all([api.powerHistory(host.id, "24h"), api.powerHistory(host.id, "7d")]).catch(() => [null, null]);
        if (!current) return;
        const next: EnginePower = day && week ? { state: "ok", host, day, week, at: new Date().toISOString() } : { state: "failed", host };
        setLoaded((prev) => ({ ...prev, byHost: { ...prev.byHost, [host.id]: next.state === "failed" && prev.byHost[host.id]?.state === "ok" ? prev.byHost[host.id]! : next } }));
      }
    })();
    return () => { current = false; };
    // `engines` folgt `urls`; neu gelesen wird nur bei anderen Adressen oder „Neu prüfen“.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, urls, round]);

  return useCallback((engineId: string, now: number) => {
    const engine = engines.find((e) => e.id === engineId);
    if (!loaded.hosts || !engine) return enginePowerFacts({ state: "loading" }, now);
    const host = engineHost(engine.url, loaded.hosts);
    if (!host) return enginePowerFacts({ state: "unmatched" }, now);
    return enginePowerFacts(loaded.byHost[host.id] ?? { state: "loading" }, now);
  }, [engines, loaded]);
}
