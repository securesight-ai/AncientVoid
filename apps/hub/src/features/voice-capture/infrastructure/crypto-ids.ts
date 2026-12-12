/** EPIC-P112 T112.14 — node:crypto hinter dem Ids-Port. */
import { randomUUID } from "node:crypto";
import type { Ids } from "../application/ids.ts";

export function cryptoIds(): Ids {
  return { newId: () => randomUUID() };
}
