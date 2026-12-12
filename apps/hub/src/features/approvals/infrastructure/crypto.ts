/** EPIC-P112 T112.18 — node:crypto hinter Ids-/Hasher-Ports. */
import { createHash, createHmac, randomUUID } from "node:crypto";
import type { Hasher } from "../application/hasher.ts";
import type { Ids } from "../application/ids.ts";

export function nodeApprovalsIds(): Ids {
  return { newId: () => randomUUID() };
}

export function nodeApprovalsHasher(): Hasher {
  return {
    sha256Hex: (data) => createHash("sha256").update(data).digest("hex"),
    hmacSha256Hex: (key, data) => createHmac("sha256", key).update(data).digest("hex"),
  };
}
