/**
 * EPIC-P112 T112.36 — Composition verdrahtet die system-Tür (D4).
 * I/O hinter SystemIo; Production: defaultSystemIo().
 */
import { HUB_VERSION } from "./hub-version.ts";
import {
  createSystemFeature,
  defaultSystemIo,
  type SystemIo,
} from "../features/system/index.ts";

export interface WireSystemInput {
  /** Tests können den Port überschreiben; Production: defaultSystemIo(). */
  io?: SystemIo;
}

export function wireSystem(input: WireSystemInput = {}): { io: SystemIo; hubVersion: string } {
  return { ...createSystemFeature({ io: input.io ?? defaultSystemIo() }), hubVersion: HUB_VERSION };
}
