import type { MockupsDevicePort } from "../application/ports.ts";

const KEY = "ancientvoid.mockups.v1";

export function createMockupsDevice(copyText: (text: string) => Promise<boolean>): MockupsDevicePort {
  return {
    loadProject: () => {
      try {
        return (JSON.parse(localStorage.getItem(KEY) ?? "{}") as { project?: string }).project ?? null;
      } catch {
        return null;
      }
    },
    saveProject: (project) => {
      try {
        localStorage.setItem(KEY, JSON.stringify({ project }));
      } catch {
        /* Speicher gesperrt: die Wahl gilt nur für diese Sitzung. */
      }
    },
    // Der eine Weg ins System-Clipboard (ADR-0090, BUG-0478): ohne Clipboard-API schreibt der Rückfall.
    copy: (text) => copyText(text),
  };
}
