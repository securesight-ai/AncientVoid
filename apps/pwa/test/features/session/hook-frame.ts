import { vi } from "vitest";
import type { SessionAwareApi } from "../../../src/features/session/application/ports.ts";

/** Ein Teil der Schnittstelle als ganze: die Tests füllen nur, was der Hook ruft. */
export const fake = <T extends object>(part: Partial<T>): T => part as T;

export const fakeApi = (part: Partial<SessionAwareApi>) => fake<SessionAwareApi>(part);

/**
 * Die Laufzeit liefert für jeden `useContext` denselben Wert: ein Rahmen, der zugleich der Client ist
 * (`useApi` nimmt den Kontext, `useSessionFrame` ebenso). `extra` ergänzt den Rahmen (shell, device, …).
 */
export const frameWith = (api: Partial<SessionAwareApi>, extra: object = {}) => ({ ...api, sessionApiFor: () => api, ...extra });

/** Ersatz für `window`/`navigator` in der Node-Umgebung (useOnline und Outbox hören auf online/offline). */
export function stubBrowser(onLine = true): void {
  vi.stubGlobal("navigator", { onLine });
  vi.stubGlobal("window", { addEventListener: () => undefined, removeEventListener: () => undefined });
}
