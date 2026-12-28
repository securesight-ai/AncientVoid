import { VAULT_NAME_PATTERN } from "@ancientvoid/contracts";

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue", ß: "ss" };

/** Name der eigenen Fassung nach einem Konflikt: „Notiz Kopie 2026-12-28 1405“, ab dem zweiten Versuch mit Zähler. */
export function copyName(path: string, label: string, now: Date, attempt = 0): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}${two(now.getMinutes())}`;
  const suffix = ` ${label} ${stamp}${attempt ? `-${attempt + 1}` : ""}`;
  const stem = (path.split("/").pop() ?? "").replace(/\.mdx?$/i, "").replace(/[äöüÄÖÜß]/g, (c) => UMLAUTS[c]!).replace(/[^A-Za-z0-9 ._-]/g, "-").slice(0, 60).trim();
  const name = stem + suffix;
  // Dateien von außen dürfen Zeichen tragen, die der Hub beim Anlegen ablehnt.
  return VAULT_NAME_PATTERN.test(name) ? name : suffix.trim();
}
