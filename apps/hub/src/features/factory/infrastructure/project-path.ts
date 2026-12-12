/**
 * EPIC-P112 T112.13 — Projektpfad für Factory-Start (I/O aus presentation).
 */
import { realpath } from "node:fs/promises";

export async function resolveProjectRoot(project: string): Promise<string> {
  return realpath(project);
}
