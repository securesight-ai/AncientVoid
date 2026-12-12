/**
 * EPIC-P112 T112.43a — hier und nur hier spricht desktop mit node:crypto.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DesktopIo } from "../application/ports.ts";

export function createNodeDesktopIo(): DesktopIo {
  return {
    randomUUID,
    sha256Hex: (data) => createHash("sha256").update(data).digest("hex"),
    randomHex: (byteCount) => randomBytes(byteCount).toString("hex"),
  };
}
