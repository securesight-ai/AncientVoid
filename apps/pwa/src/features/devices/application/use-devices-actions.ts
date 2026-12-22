import { useMemo } from "preact/hooks";
import { useDevicesFrame } from "./frame-context.ts";
import type { DevicesClient } from "./ports.ts";

/** Die Hub-Aufrufe der Geräte-Ebene für die Präsentation: sie zeigt und ruft diese Funktionen,
 * den HTTP-Client des Frames fasst sie nicht an (N25). Die Funktionen sind je Frame stabil. */
export function useDevicesActions(): DevicesClient {
  const { api } = useDevicesFrame();
  return useMemo<DevicesClient>(
    () => ({
      devicesStatus: () => api.devicesStatus(),
      deviceSetupStatus: () => api.deviceSetupStatus(),
      deviceSetupStart: (sdkRoot) => api.deviceSetupStart(sdkRoot),
      deviceImages: () => api.deviceImages(),
      deviceCreateAvd: (input) => api.deviceCreateAvd(input),
      deviceStart: (avd, sessionId) => api.deviceStart(avd, sessionId),
      deviceStop: (serial) => api.deviceStop(serial),
      deviceLease: (serial, sessionId) => api.deviceLease(serial, sessionId),
      deviceRelease: (serial, generation) => api.deviceRelease(serial, generation),
      deviceAction: (serial, generation, geometryVersion, action) => api.deviceAction(serial, generation, geometryVersion, action),
      deviceFrame: (serial) => api.deviceFrame(serial),
      deviceLogs: (serial) => api.deviceLogs(serial),
      deviceTree: (serial) => api.deviceTree(serial),
      deviceInstall: (serial, generation, attachmentId) => api.deviceInstall(serial, generation, attachmentId),
      deviceTests: (serial) => api.deviceTests(serial),
      deviceRunTest: (test) => api.deviceRunTest(test),
      deviceAbortTest: (serial, runId) => api.deviceAbortTest(serial, runId),
      artifactUrl: (path) => api.artifactUrl(path),
    }),
    [api],
  );
}
