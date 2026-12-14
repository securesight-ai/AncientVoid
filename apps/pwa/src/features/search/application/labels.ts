import type { TranscriptRole } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { ROLE_KEYS } from "../domain/hits.ts";

/** Fundzahl in Worten — Deutsch hat zwei Formen, der Katalog keine Pluralregel. */
export function hitsLabel(n: number): string {
  return t(n === 1 ? "search.hits_one" : "search.hits_many", { n });
}

export function roleLabel(role: TranscriptRole): string {
  return t(ROLE_KEYS[role]);
}
