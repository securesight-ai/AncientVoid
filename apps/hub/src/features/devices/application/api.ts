import type {
  AdbDeviceEntry,
  AvdDescriptor,
  DeviceAction,
  DeviceAvdCreateInput,
  DeviceImageList,
  DeviceSetupStatus,
  DeviceStatus,
  DeviceTestCase,
  DeviceTestRun,
} from "@ancientvoid/contracts";

/**
 * ADR-0067: was die Routen von den Android-Testgeräten brauchen — genau diese Methoden.
 * Implementierung: infrastructure/device-service.ts, gebunden in composition/devices.ts.
 */
export interface DevicesApi {
  readonly setup: {
    status(): DeviceSetupStatus;
    start(sdkRootRaw: string): Promise<{ started: boolean; status: DeviceSetupStatus }>;
  };
  status(): Promise<DeviceStatus>;
  listImages(): DeviceImageList;
  createAvd(input: DeviceAvdCreateInput): Promise<AvdDescriptor>;
  startEmulator(avdName: string, sessionId: string | null): Promise<AdbDeviceEntry>;
  stopEmulator(serial: string, reason?: string): Promise<{ serial: string; stopped: boolean }>;
  acquireLease(serial: string, sessionId: string | null, owner: string): Promise<{ serial: string; generation: number }>;
  releaseLease(serial: string, generation: number, reason?: string): { serial: string; released: boolean };
  act(input: { serial: string; generation: number; geometryVersion: number; action: DeviceAction }): Promise<{ serial: string; geometryVersion: number; seq: number }>;
  frame(serial: string): Promise<{ data: Buffer; seq: number; width: number; height: number; geometryVersion: number } | null>;
  logs(serial: string, bytes?: number): Promise<{ text: string; truncated: boolean; at: string }>;
  tree(serial: string): Promise<{ xml: string; truncated: boolean; at: string }>;
  installApk(serial: string, generation: number, apkPath: string, expectedSha256: string): Promise<{ serial: string; sha256: string; detail: string }>;
  listTests(serial: string): DeviceTestRun[];
  /** PNG-Bytes des Test-Artefakts; null wenn keins. I/O bleibt in infrastructure. */
  artifactBytes(serial: string, runId: string): Buffer | null;
  runTest(test: DeviceTestCase, sessionId: string | null): Promise<DeviceTestRun>;
  abortTest(serial: string, runId: string): boolean;
}
