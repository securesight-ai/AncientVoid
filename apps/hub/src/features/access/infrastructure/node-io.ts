/**
 * EPIC-P112 T112.40 — hier und nur hier spricht access mit node:os (Homedir).
 */
import { homedir } from "node:os";
import type { AccessIo } from "../application/ports.ts";

export function createNodeAccessIo(): AccessIo {
  return { homedir };
}
