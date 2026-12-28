import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { AccountQuotaEntry, EndpointEntryView, HarnessInventoryEntry, HarnessProgramEntry, InferenceSourceList } from "@ancientvoid/contracts";
import { accountFacts, byUrgency, endpointFacts, engineFacts, programFacts, verdictOf, withoutHub, type CatalogAnswer, type ProviderEntry, type ProviderFact, type ProviderKind, type Sourced } from "./provider-facts.ts";
import { useStatusFrame } from "./frame-context.ts";
import type { StatusAdapterInfo, StatusAdapterUsage } from "./ports.ts";
import { useEnginePower } from "./use-engine-power.ts";

type InventoryList = { items: HarnessInventoryEntry[]; programs?: HarnessProgramEntry[] };

type Entry = ProviderEntry<StatusAdapterInfo>;
export type SourceName = "inventory" | "endpoints" | "engines" | "accounts";
const LOADING = { state: "loading" } as const;
const NO_ENGINES: InferenceSourceList["quellen"] = [];
/** So oft rückt das Alter der Messungen auf der offenen Seite nach. */
const CLOCK_MS = 30_000;

/** Fällt ein Abruf aus, bleibt der letzte Stand mit seinem alten Zeitpunkt stehen. */
const settle = <T,>(previous: Sourced<T>, answer: T | null): Sourced<T> =>
  answer !== null ? { state: "ok", value: answer, at: new Date().toISOString() } : previous.state === "ok" ? previous : { state: "failed" };

/** Programme, Endpoints und lokale Engines dieses Hubs als eine Liste; jede Quelle darf einzeln ausfallen. */
export function useProviders(adapters: StatusAdapterInfo[], usage: Record<string, StatusAdapterUsage>, host: string, connected: boolean) {
  const { api } = useStatusFrame();
  const [inventoryList, setInventory] = useState<Sourced<InventoryList>>({ state: "idle" });
  const [endpoints, setEndpoints] = useState<Sourced<EndpointEntryView[]>>(LOADING);
  const [engines, setEngines] = useState<Sourced<InferenceSourceList>>(LOADING);
  const [accounts, setAccounts] = useState<Sourced<AccountQuotaEntry[]>>(LOADING);
  const [catalogs, setCatalogs] = useState<Record<string, Sourced<CatalogAnswer>>>({});
  const [failed, setFailed] = useState<SourceName[]>([]);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => { alive.current = false; clearInterval(timer); };
  }, []);

  useEffect(() => {
    let current = true;
    const load = async <T,>(name: SourceName, request: Promise<T>, store: (next: (previous: Sourced<T>) => Sourced<T>) => void) => {
      const answer = await request.catch(() => null);
      if (!current) return;
      setFailed((names) => (answer === null ? [...names.filter((n) => n !== name), name] : names.filter((n) => n !== name)));
      store((previous) => settle(previous, answer));
      setNow(Date.now());
    };
    setBusy(true);
    void Promise.all([
      round > 0 && load("inventory", api.inventory(), setInventory),
      load("endpoints", api.endpoints(), setEndpoints),
      load("engines", api.engines(), setEngines),
      load("accounts", api.accounts(), setAccounts),
    ]).then(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [api, round]);

  const power = useEnginePower(engines.state === "ok" ? engines.value.quellen : NO_ENGINES, round);
  const [checking, setChecking] = useState(false);
  const checkModels = async (id: string) => {
    if (checking || !connected) return;
    setChecking(true);
    const answer = await api.catalog(id).catch(() => null);
    if (!alive.current) return;
    setCatalogs((all) => ({ ...all, [id]: settle(all[id] ?? LOADING, answer) }));
    setChecking(false);
    setNow(Date.now());
  };

  /** Neu prüfen: Endpoints einmal anfragen, danach alle Quellen frisch lesen. */
  const refresh = async () => {
    setBusy(true);
    if (endpoints.state === "ok") await Promise.allSettled(endpoints.value.map((e) => api.probeEndpoint(e.id)));
    if (alive.current) setRound((n) => n + 1);
  };

  const providers = useMemo(() => {
    const entry = (kind: ProviderKind, id: string, name: string, measured: ProviderFact[]): Entry => {
      const facts = connected ? measured : withoutHub(measured);
      return { key: `${host}/${kind}/${id}`, kind, id, name, facts, verdict: verdictOf(kind, facts) };
    };
    const programs = adapters.map((adapter): Entry => {
      const found = inventoryList.state === "ok" ? programOf(adapter, inventoryList.value) : null;
      const facts = programFacts({
        inventory: inventoryList.state === "ok" ? { ...inventoryList, value: found } : inventoryList,
        catalog: catalogs[adapter.id] ?? { state: "idle" },
        usage: usage[adapter.id],
        now,
      });
      return { ...entry("program", adapter.id, adapter.id, facts), adapter, ...(found && found.id !== adapter.id ? { harness: found.id } : {}) };
    });
    const remote = endpoints.state === "ok" ? endpoints.value.map((e) => entry("endpoint", e.id, e.name, endpointFacts(e, now))) : [];
    const local = engines.state === "ok" ? engines.value.quellen.map((q) => entry("engine", q.id, q.label, engineFacts({ ok: q.status.ok, lastSampleAt: q.lastSampleAt }, now, power(q.id, now)))) : [];
    const owned = accounts.state === "ok" ? accounts.value.map((a) => entry("account", a.id, a.label, accountFacts(a, now))) : [];
    return byUrgency([...programs, ...owned, ...remote, ...local]);
  }, [adapters, usage, host, inventoryList, endpoints, engines, accounts, catalogs, now, connected, power]);

  const inventory: Sourced<HarnessInventoryEntry[]> = inventoryList.state === "ok" ? { ...inventoryList, value: inventoryList.value.items } : inventoryList;
  /** Auf dem Rechner gefunden, aber nicht in der Hub-Konfiguration. */
  const unused = inventoryList.state === "ok" ? inventoryList.value.items.filter((item) => item.version && !adapters.some((a) => programOf(a, inventoryList.value)?.id === item.id)) : [];
  return { providers, unused, inventory, failed, busy, refresh, checkModels, checking, now, loading: endpoints.state === "loading" || engines.state === "loading" };
}

/**
 * Das Programm hinter einer Registrierung. Neuere Hubs prüfen es je Registrierung (eigener Pfad, ACP-Preset);
 * ältere liefern nur den Katalog, dann gilt der Eintrag mit derselben Id. `null`: ohne eigenes Programm.
 */
function programOf(adapter: StatusAdapterInfo, list: InventoryList): { id: string; version: string | null } | null {
  const program = list.programs?.find((p) => p.adapterId === adapter.id);
  if (program) return program.command === null ? null : { id: program.harness ?? adapter.id, version: program.version };
  const { items } = list;
  return items.find((item) => item.id === adapter.id) ?? items.find((item) => item.id === adapter.harness) ?? null;
}
