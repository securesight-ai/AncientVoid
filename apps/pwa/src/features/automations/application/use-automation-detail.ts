import { useEffect, useState } from "preact/hooks";
import type { AutomationHistoryEntry, AutomationInfo, SwarmStart } from "@ancientvoid/contracts";
import { useAutomationsFrame, useClient } from "./frame-context.ts";

/** Verlauf (Offlinekopie zuerst, K10), eingefrorene Swarm-Vorlage und das Aufgeben unklarer Läufe. */
export function useAutomationDetail(info: AutomationInfo, offline: boolean, cacheKey: string) {
  const client = useClient();
  const frame = useAutomationsFrame();
  const definition = info.definition;
  const [history, setHistory] = useState<AutomationHistoryEntry[] | null>(null);
  /** Abrufzeitpunkt der angezeigten Einträge; gesetzt nur, solange sie aus der Offlinekopie stammen. */
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [template, setTemplate] = useState<SwarmStart | null>(null);
  const [templateError, setTemplateError] = useState("");
  const [resolveError, setResolveError] = useState("");

  useEffect(() => {
    let alive = true; setTemplate(null); setTemplateError("");
    if (definition.target.kind === "swarm" && !offline) void client.automationTemplate(definition.id).then((value) => { if (alive) setTemplate(value); }).catch((err) => { if (alive) setTemplateError(String(err)); });
    return () => { alive = false; };
  }, [client, definition.id, definition.generation, offline]);

  useEffect(() => {
    let alive = true;
    const cached = cacheKey ? frame.cache.read(cacheKey)?.histories.find((h) => h.id === definition.id) : undefined;
    setHistory(cached?.entries ?? null); setCachedAt(cached?.at ?? null); setError("");
    if (offline) { if (!cached) setError("Für diesen Plan ist kein Offline-Verlauf gespeichert."); return; }
    void client.automationHistory(definition.id).then((entries) => {
      if (!alive) return;
      setHistory(entries); setCachedAt(null);
      const snapshot = frame.cache.read(cacheKey);
      if (snapshot) frame.cache.write(cacheKey, { ...snapshot, histories: [...snapshot.histories.filter((h) => h.id !== definition.id), { id: definition.id, at: new Date().toISOString(), entries: entries.slice(0, 100) }] });
    }).catch((err) => { if (alive) setError(err instanceof Error ? err.message : "Verlauf nicht lesbar"); });
    return () => { alive = false; };
  }, [client, definition.id, definition.generation, info.lastOccurrence?.utc, info.lastOccurrence?.state, info.lastOccurrence?.outcome, offline, cacheKey]);

  /** ADR-0072: ohne Referenz gibt es keinen Abgleich — `onDone` läuft nach erfolgreichem Aufgeben. */
  const resolve = async (claimKey: string, note: string, onDone: () => void) => {
    setResolveError("");
    try {
      await client.automationResolve(definition.id, claimKey, note.trim());
      onDone();
      setHistory(await client.automationHistory(definition.id));
    } catch (err) { setResolveError(err instanceof Error ? err.message : "Aufgeben fehlgeschlagen"); }
  };
  return { history, cachedAt, error, template, templateError, resolveError, clearResolveError: () => setResolveError(""), resolve };
}
