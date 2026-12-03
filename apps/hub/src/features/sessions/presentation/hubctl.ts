/**
 * EPIC-P101 T101.22 — hubctl-Session-Befehle als zweite Presentation (HTTP-Client).
 * apps/hubctl importiert diese Helfer; T101.30 stellt auf application-API um.
 */
import type { NormalizedEvent } from "@ancientvoid/contracts";

export interface HubctlSessionRow {
  id: string;
  adapter: string;
  project: string;
  status: string;
  createdAt: string;
  lastSeq: number;
  workspaceMode?: string;
}

export type HubctlApi = <T>(path: string, init?: RequestInit) => Promise<T>;

export function formatSessionRow(s: HubctlSessionRow): string {
  const short = s.id.slice(0, 8);
  return `${short}  ${s.status.padEnd(18)} ${s.adapter.padEnd(10)} ${(s.workspaceMode ?? "unknown").padEnd(8)} #${String(s.lastSeq).padEnd(6)} ${s.project}`;
}

export async function hubctlListSessions(
  api: HubctlApi,
  opts: { emptyLabel: string; write: (line: string) => void },
): Promise<void> {
  const sessions = await api<HubctlSessionRow[]>("/api/sessions");
  if (sessions.length === 0) opts.write(opts.emptyLabel);
  for (const s of sessions) opts.write(formatSessionRow(s));
}

export async function hubctlShowSession(
  api: HubctlApi,
  id: string,
  opts: {
    driftYes: string;
    driftNo: string;
    write: (line: string) => void;
  },
): Promise<void> {
  const s = await api<HubctlSessionRow>(`/api/sessions/${id}`);
  opts.write(JSON.stringify(s, null, 2));
  try {
    const place = await api<{
      mode: string;
      path: string;
      drift: { headMoved: boolean; branchChanged: boolean } | null;
    }>(`/api/sessions/${id}/workplace`);
    const drift = place.drift
      ? place.drift.headMoved || place.drift.branchChanged
        ? opts.driftYes
        : opts.driftNo
      : "";
    opts.write(`workplace: ${place.mode} ${place.path}${drift}`);
  } catch {
    // ältere Hubs kennen die Route nicht
  }
  try {
    const adapters = await api<{ id: string; capabilities?: { resume?: { argv: string[] } } }[]>(
      "/api/adapters",
    );
    const resume = adapters.find((a) => a.id === s.adapter)?.capabilities?.resume;
    if (resume) {
      const cmd = resume.argv
        .map((part) => part.replaceAll("{sessionId}", "<session-id>").replaceAll("{token}", "<resume-token>"))
        .join(" ");
      opts.write(`resume: ${cmd}`);
    }
  } catch {
    // Hub ohne adapters-Route: Session bleibt gedruckt
  }
}

export async function hubctlSessionEvents(
  api: HubctlApi,
  id: string,
  after: string,
  writeEvent: (e: NormalizedEvent) => void,
): Promise<void> {
  const events = await api<NormalizedEvent[]>(`/api/sessions/${id}/events?afterSeq=${after}`);
  for (const e of events) writeEvent(e);
}

export async function hubctlSessionTailOnce(
  api: HubctlApi,
  id: string,
  writeEvent: (e: NormalizedEvent) => void,
): Promise<void> {
  const events = await api<NormalizedEvent[]>(`/api/sessions/${id}/events`);
  for (const e of events) writeEvent(e);
}
