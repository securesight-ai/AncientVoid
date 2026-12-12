/**
 * EPIC-P112 T112.36 — Composition verdrahtet die system-Tür (D4).
 * I/O hinter SystemIo; Production: defaultSystemIo().
 */
import {
  createSystemFeature,
  defaultSystemIo,
  type SystemIo,
} from "../features/system/index.ts";

export interface WireSystemInput {
  /** Tests können den Port überschreiben; Production: defaultSystemIo(). */
  io?: SystemIo;
}

export function wireSystem(input: WireSystemInput = {}): { io: SystemIo } {
  return createSystemFeature({ io: input.io ?? defaultSystemIo() });
}
