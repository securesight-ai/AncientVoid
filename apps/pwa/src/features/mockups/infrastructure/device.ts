import type { MockupsDevicePort } from "../application/ports.ts";

const KEY = "ancientvoid.mockups.v1";

export function createMockupsDevice(): MockupsDevicePort {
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
    copy: (text) => void navigator.clipboard?.writeText(text),
  };
}
