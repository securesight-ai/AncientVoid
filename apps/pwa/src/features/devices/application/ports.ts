/** Port-Typen für devices (T112.86) — kein shared/api-Import. */
import type {
  AvdDescriptor,
  DeviceAction,
  DeviceImageList,
  DeviceSetupStatus,
  DeviceStatus,
  DeviceTestCase,
  DeviceTestRun,
} from "@ancientvoid/contracts";

/** Kopie aus app/windows/protocol.ts (EPIC-P112 T112.146): Fensterziel, wie die Fensterliste es fuehrt. */
export type PopoutTarget =
  | { kind: "session"; sessionId: string; hostId?: string }
  | { kind: "changes" | "files" | "report" | "forge" | "search" | "environment"; sessionId: string; hostId?: string }
  | { kind: "queue" }
  | { kind: "nyx" }
  | { kind: "chat" }
  | { kind: "tool"; page: "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz" }
  | { kind: "graph"; sessionId: string; hostId?: string }
  | { kind: "file"; sessionId?: string; project?: string; path: string; hostId?: string }
  | { kind: "vault"; path?: string }
  | { kind: "browser"; sessionId: string; hostId?: string }
  | { kind: "device" }
  | { kind: "filetree" };

export type PopoutResult = "opened" | "focused" | "blocked";

/** Session-Felder, die die Geräte-Ebene für ihr Etikett braucht. */
export interface DeviceSessionInfo {
  id: string;
  title?: string | null;
  project: string;
  hostId?: string | null;
}

interface DeviceFrameImage {
  url: string;
  seq: number;
  geometryVersion: number;
  width: number;
  height: number;
}

/** Port: Hub-HTTP der Testgeräte (host-lokal). */
export interface DevicesClient {
  devicesStatus(): Promise<DeviceStatus>;
  deviceSetupStatus(): Promise<DeviceSetupStatus>;
  deviceSetupStart(sdkRoot: string): Promise<DeviceSetupStatus>;
  deviceImages(): Promise<DeviceImageList>;
  deviceCreateAvd(input: { name: string; image: string; profile: string }): Promise<AvdDescriptor>;
  deviceStart(avd: string, sessionId: string | null): Promise<unknown>;
  deviceStop(serial: string): Promise<unknown>;
  deviceLease(serial: string, sessionId: string | null): Promise<{ serial: string; generation: number }>;
  deviceRelease(serial: string, generation: number): Promise<unknown>;
  deviceAction(serial: string, generation: number, geometryVersion: number, action: DeviceAction): Promise<unknown>;
  deviceFrame(serial: string): Promise<DeviceFrameImage | null>;
  deviceLogs(serial: string): Promise<{ text: string; truncated: boolean; at: string }>;
  deviceTree(serial: string): Promise<string>;
  deviceInstall(serial: string, generation: number, attachmentId: string): Promise<unknown>;
  deviceTests(serial: string): Promise<{ runs: DeviceTestRun[] }>;
  deviceRunTest(test: DeviceTestCase): Promise<DeviceTestRun>;
  deviceAbortTest(serial: string, runId: string): Promise<unknown>;
  artifactUrl(path: string): Promise<string>;
}

/** Port: Fenster, Ebenen und Hub-Stand aus `app/`. */
export interface DevicesShell {
  openPopout(target: PopoutTarget): Promise<PopoutResult>;
  getHubStatus(): { sessions: readonly DeviceSessionInfo[] };
  onLayerOpen(open: () => void): () => void;
  remoteHost(hostId: string | null | undefined): string | null;
}
