import { useEffect, useMemo, useState } from "preact/hooks";
import type { AutomationInfo, Swarm } from "@ancientvoid/contracts";
import { REASON_LABEL, STATE_LABEL } from "../domain/labels.ts";
import { useAutomationsFrame, useClient } from "./frame-context.ts";
import type { AutomationsClient } from "./ports.ts";

/** Der Client des gewählten Ausführungsrechners (null = dieser Hub); die Pane stellt ihn dem Baum bereit. */
export function useHostClient(host: string | null): AutomationsClient {
  const { api } = useAutomationsFrame();
  return useMemo(() => api.forHost(host), [api, host]);
}

/** Liste der Automationen: Offlinekopie zuerst, danach alle 3 s frisch (K10: die Kopie beweist keinen Erfolg). */
function useAutomationsList() {
  const frame = useAutomationsFrame();
  const client = useClient();
  const [automations, setAutomations] = useState<AutomationInfo[] | null>(null);
  const [readError, setReadError] = useState("");
  const [online, setOnline] = useState(false);
  const [at, setAt] = useState("");
  const [cacheKey, setCacheKey] = useState("");
  const [networkAvailable, setNetworkAvailable] = useState(navigator.onLine);

  useEffect(() => {
    const update = () => setNetworkAvailable(navigator.onLine);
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
    void frame.cache.key(client.automationsScope).then((key) => {
      if (!alive) return;
      setCacheKey(key);
      const cached = frame.cache.read(key);
      if (cached) { setAutomations(cached.list); setAt(cached.at); }
      let pending = false;
      const tick = async () => {
        if (pending || !alive) return;
        pending = true;
        try {
          const list = await client.automations();
          if (!alive) return;
          const fetchedAt = new Date().toISOString();
          setAutomations(list); setAt(fetchedAt); setOnline(true); setReadError("");
          frame.cache.write(key, { at: fetchedAt, list, histories: frame.cache.read(key)?.histories ?? [] });
        } catch (err) {
          if (alive) { setOnline(false); setReadError(err instanceof Error ? err.message : "Abruf fehlgeschlagen"); }
        } finally { pending = false; }
      };
      void tick();
      timer = setInterval(tick, 3000);
    }).catch((err) => { if (alive) setReadError(String(err)); });
    return () => { alive = false; if (timer) clearInterval(timer); };
  }, [client, frame]);

  const reload = async () => { setAutomations(await client.automations()); };
  return { automations, readError, at, cacheKey, offline: !online || !networkAvailable, reload };
}

/** Auswahllisten für Formular und Einmal-Session: Harnesses, Projekte, vorhandene Swarms. */
function useAutomationTargets(onError: (message: string) => void) {
  const client = useClient();
  const [adapters, setAdapters] = useState<{ id: string }[]>([]);
  const [projects, setProjects] = useState<{ path: string }[]>([]);
  const [swarms, setSwarms] = useState<Swarm[]>([]);
  useEffect(() => {
    let alive = true;
    void Promise.all([client.adapters(), client.projects(), client.swarmList()]).then(([a, p, r]) => {
      if (alive) { setAdapters(a); setProjects(p.projects); setSwarms(r); }
    }).catch((err) => { if (alive) onError(err instanceof Error ? err.message : "Ziele nicht lesbar"); });
    return () => { alive = false; };
  }, [client]);
  return { adapters, projects, swarms };
}

/** Alles, was die Automationen-Pane eines Ausführungsrechners lädt und ausführt. */
export function useAutomationsWorkspace() {
  const client = useClient();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useAutomationsList();
  const targets = useAutomationTargets(setError);
  const { offline, reload } = list;

  /** `onRan` meldet die Automation, die gerade gestartet wurde (die Pane wählt sie aus). */
  const perform = async (info: AutomationInfo, action: "run" | "enable", onRan?: (id: string) => void) => {
    if (offline || !navigator.onLine) return;
    setBusy(true); setError("");
    try {
      if (action === "enable") await client.automationSetEnabled(info.definition.id, !info.definition.enabled, info.definition.generation);
      else {
        const claim = await client.automationRunNow(info.definition.id, info.definition.generation);
        onRan?.(info.definition.id);
        if (claim.state === "skipped" || claim.state === "unknown") setError(`${STATE_LABEL[claim.state]}: ${claim.reason ? REASON_LABEL[claim.reason] : claim.detail ?? "Start unklar"}`);
      }
      await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Operation fehlgeschlagen"); }
    finally { setBusy(false); }
  };
  const remove = async (info: AutomationInfo) => {
    if (offline || !navigator.onLine) return;
    setBusy(true); setError("");
    try {
      await client.automationDelete(info.definition.id);
      await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Löschen fehlgeschlagen"); }
    finally { setBusy(false); }
  };
  /** Nach dem Speichern: Liste neu lesen, ein Fehler landet in der Fehlerzeile. */
  const refreshAfterSave = () => { void reload().catch((err) => setError(String(err))); };

  return { ...list, ...targets, error, busy, perform, remove, refreshAfterSave };
}
