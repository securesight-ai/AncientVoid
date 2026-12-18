import type {
  AvdDescriptor,
  DeviceImageList,
  DeviceSetupStatus,
  DeviceStatus,
  DeviceTestRun,
} from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import { getToken } from "../../../shared/session/token.ts";
import type { DevicesClient } from "../application/ports.ts";

/** Feature-eigene Geräte-HTTP (aus shared/api.ts herausgelöst, T112.86; EPIC-P42, ADR-0067). */
export function createDevicesHttpClient({ api }: Http): DevicesClient {
  return {
    devicesStatus: () => api<DeviceStatus>("/api/devices"),
    deviceSetupStatus: () => api<DeviceSetupStatus>("/api/devices/setup"),
    deviceSetupStart: (sdkRoot) => api<DeviceSetupStatus>("/api/devices/setup", { method: "POST", body: JSON.stringify({ sdkRoot }) }),
    deviceImages: () => api<DeviceImageList>("/api/devices/images"),
    deviceCreateAvd: (input) => api<AvdDescriptor>("/api/devices/avds", { method: "POST", body: JSON.stringify(input) }),
    deviceStart: (avd, sessionId) => api<unknown>("/api/devices/start", { method: "POST", body: JSON.stringify({ avd, ...(sessionId ? { sessionId } : {}) }) }),
    deviceStop: (serial) => api<{ serial: string; stopped: boolean }>("/api/devices/stop", { method: "POST", body: JSON.stringify({ serial }) }),
    deviceLease: (serial, sessionId) => api<{ serial: string; generation: number }>("/api/devices/lease", { method: "POST", body: JSON.stringify({ serial, ...(sessionId ? { sessionId } : {}) }) }),
    deviceRelease: (serial, generation) => api<{ serial: string; released: boolean }>("/api/devices/release", { method: "POST", body: JSON.stringify({ serial, generation }) }),
    deviceAction: (serial, generation, geometryVersion, action) =>
      api<{ serial: string; geometryVersion: number; seq: number }>("/api/devices/action", { method: "POST", body: JSON.stringify({ serial, generation, geometryVersion, action }) }),
    deviceFrame: async (serial) => {
      const res = await fetch(`/api/devices/${encodeURIComponent(serial)}/frame`, { headers: { authorization: `Bearer ${getToken()}` }, cache: "no-store" });
      if (res.status === 204) return null;
      if (!res.ok) throw new Error(`${res.status}`);
      return {
        url: URL.createObjectURL(await res.blob()),
        seq: Number(res.headers.get("x-frame-seq") ?? "0"),
        geometryVersion: Number(res.headers.get("x-geometry") ?? "0"),
        width: Number(res.headers.get("x-frame-width") ?? "0"),
        height: Number(res.headers.get("x-frame-height") ?? "0"),
      };
    },
    deviceLogs: (serial) => api<{ text: string; truncated: boolean; at: string }>(`/api/devices/${encodeURIComponent(serial)}/logs`),
    deviceTree: async (serial) => {
      const res = await fetch(`/api/devices/${encodeURIComponent(serial)}/tree`, { headers: { authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error(`${res.status}`);
      return res.text();
    },
    deviceInstall: (serial, generation, attachmentId) =>
      api<{ serial: string; sha256: string; detail: string }>("/api/devices/install", { method: "POST", body: JSON.stringify({ serial, generation, attachmentId }) }),
    deviceTests: (serial) => api<{ runs: DeviceTestRun[] }>(`/api/devices/tests?serial=${encodeURIComponent(serial)}`),
    deviceRunTest: (test) => api<DeviceTestRun>("/api/devices/tests", { method: "POST", body: JSON.stringify({ test }) }),
    deviceAbortTest: (serial, runId) => api<{ ok: boolean }>(`/api/devices/tests/${runId}/abort`, { method: "POST", body: JSON.stringify({ serial }) }),
    artifactUrl: async (path) => {
      const res = await fetch(path, { headers: { authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error(`${res.status}`);
      return URL.createObjectURL(await res.blob());
    },
  };
}
