import type { TranscriptRole } from "@ancientvoid/contracts";
import { ROLE_KEYS } from "../domain/hits.ts";
import { tSearch } from "../i18n.ts";

/** Fundzahl in Worten — Deutsch hat zwei Formen, der Katalog keine Pluralregel. */
export function hitsLabel(n: number): string {
  return tSearch(n === 1 ? "search.hits_one" : "search.hits_many", { n });
}

export function roleLabel(role: TranscriptRole): string {
  return tSearch(ROLE_KEYS[role]);
}
