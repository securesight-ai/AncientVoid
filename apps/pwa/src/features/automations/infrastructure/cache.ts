import { AutomationInfo, AutomationHistoryEntry, ExternalJobsResponse } from "@ancientvoid/contracts";
import { getToken } from "../../../shared/session/token.ts";
import { sha256Hex } from "../application/sha256.ts";
import type { AutomationCachePort, AutomationSnapshot } from "../application/ports.ts";

/** K10: keine Token-Klartexte und kein Vermischen von Peer-/Geräteprojektionen.
 * v2 seit EPIC-P73: external-Sektion dazu (alte v1-Kopien werden ignoriert). */
async function automationCacheKey(scope: string): Promise<string> {
  return `ancientvoid.automations.v2:${scope}:${await sha256Hex(getToken())}`;
}

function readAutomationSnapshot(key: string): AutomationSnapshot | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!raw || typeof raw !== "object") return null;
    const data = raw as Record<string, unknown>;
    if (typeof data.at !== "string" || !Number.isFinite(Date.parse(data.at)) || !Array.isArray(data.histories)) return null;
    const list = AutomationInfo.array().parse(data.list);
    const histories = data.histories.map((item: { id: string; at: string; entries: unknown }) => ({ id: item.id, at: item.at, entries: AutomationHistoryEntry.array().parse(item.entries) }));
    const external = data.external === undefined ? undefined : ExternalJobsResponse.parse(data.external);
    return { at: data.at, list, histories, ...(external !== undefined ? { external } : {}) };
  } catch (err) { console.warn("Automations-Offlinekopie nicht lesbar", err); return null; }
}

function writeAutomationSnapshot(key: string, snapshot: AutomationSnapshot): void {
  try { localStorage.setItem(key, JSON.stringify(snapshot)); }
  catch (err) { console.warn("Automations-Offlinekopie nicht speicherbar", err); }
}

export function createAutomationCache(): AutomationCachePort {
  return { key: automationCacheKey, read: readAutomationSnapshot, write: writeAutomationSnapshot };
}
