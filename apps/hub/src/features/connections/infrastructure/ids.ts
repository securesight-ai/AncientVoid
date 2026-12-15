import { randomUUID } from "node:crypto";

/** Kurze Zufallskennung für Token-Labels. */
export const newShortId = (): string => randomUUID().slice(0, 8);
