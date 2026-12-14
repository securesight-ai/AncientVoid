import type { LastSession, LastSessionPort } from "../application/ports.ts";

const LAST_KEY = "ancientvoid.terminal.last";

function readLast(): LastSession | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? "null") as LastSession | null;
    return v && typeof v.target === "string" && typeof v.session === "string" ? v : null;
  } catch {
    return null;
  }
}

function writeLast(v: LastSession | null): void {
  if (v) localStorage.setItem(LAST_KEY, JSON.stringify(v));
  else localStorage.removeItem(LAST_KEY);
}

export function createLastSessionStore(): LastSessionPort {
  return { read: readLast, write: writeLast };
}
