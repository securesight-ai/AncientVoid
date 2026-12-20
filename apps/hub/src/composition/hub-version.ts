import { readFileSync } from "node:fs";

/** EPIC-P116 T116.2: die eine Versionsquelle des Hubs ist `version` im Wurzel-`package.json`
 * (der Hub läuft aus dem Checkout, `node src/main.ts`). Kein zweiter, von Hand gepflegter Wert. */
function readHubVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(new URL("../../../../package.json", import.meta.url), "utf8")) as { version?: unknown };
    if (typeof pkg.version === "string" && /^\d+\.\d+\.\d+/.test(pkg.version)) return pkg.version;
  } catch {
    /* unten ehrlich unbekannt */
  }
  return "0.0.0-unbekannt";
}

export const HUB_VERSION = readHubVersion();
