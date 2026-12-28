/**
 * EPIC-P95: HTTP-Abruf eines Anbieterkontos. Ohne `apiKeyFile` geht die Anfrage ohne Schlüssel hinaus — dann steht
 * unter `url` ein Vermittler, der ihn einsetzt. Fehlertexte nennen nie Adresse oder Schlüssel.
 */
import { readFile } from "node:fs/promises";
import type { AccountFetch } from "../application/account-quota.ts";

export const accountFetch: AccountFetch = async (source, path) => {
  const headers: Record<string, string> = { accept: "application/json" };
  if (source.apiKeyFile) {
    const key = (await readFile(source.apiKeyFile, "utf8").catch(() => { throw new Error("Schlüsseldatei nicht lesbar"); })).trim();
    // Z.ai erwartet den Schlüssel ohne „Bearer“.
    headers.authorization = source.kind === "zai" ? key : `Bearer ${key}`;
  }
  const res = await fetch(`${source.url.replace(/\/$/, "")}${path}`, { headers, redirect: "error", signal: AbortSignal.timeout(10_000) })
    .catch(() => { throw new Error("Anbieter nicht erreichbar"); });
  if (!res.ok) throw new Error(`Anbieter antwortet mit HTTP ${res.status}`);
  return res.json().catch(() => { throw new Error("Antwort ist kein JSON"); });
};
