import { appHttp, type Http } from "../../../shared/session/http.ts";
import type { ChatRuntimePort, ChatRuntimeSnapshot, ChatSessionView, ChatStartupMetric, ChatTurnMetric } from "../application/ports.ts";

interface MetricGroup {
  adapter: string;
  model: string | null;
  turns: number;
  medianMs: number | null;
}

interface MetricsResponse {
  groups?: readonly MetricGroup[];
}

interface StartupMetricGroup {
  adapter: string;
  engine: string;
  model: string;
  turns: number;
  medianMs: number;
}

interface StartupResponse {
  groups?: readonly StartupMetricGroup[];
}

interface ReadyResponse {
  sessions?: { total?: number };
  serverTime?: string;
}

interface SessionRow {
  id: string;
  title?: string | null;
  project: string;
  adapter?: string | null;
  model?: string | null;
  permissionMode?: string | null;
  status: string;
  updatedAt: string;
  lastSeq?: number;
}

function createChatRuntimePort(deps: { http: Http }): ChatRuntimePort {
  const http = deps.http;
  return {
    async load(): Promise<ChatRuntimeSnapshot> {
      const [sessions, metrics, startups, ready] = await Promise.all([
        http.api<SessionRow[]>("/api/sessions"),
        http.api<MetricsResponse>("/api/metrics/turns").catch(() => ({} as MetricsResponse)),
        http.api<StartupResponse>("/api/chat/startups").catch(() => ({} as StartupResponse)),
        http.api<ReadyResponse>("/api/ready").catch(() => ({} as ReadyResponse)),
      ]);
      return {
        sessions: sessions.map((row): ChatSessionView => ({
          id: row.id,
          title: row.title ?? null,
          status: row.status,
          project: row.project,
          adapter: row.adapter ?? null,
          model: row.model ?? null,
          permissionMode: row.permissionMode ?? null,
          updatedAt: row.updatedAt,
          lastSeq: row.lastSeq ?? 0,
        })),
        metrics: (metrics.groups ?? []).map((row): ChatTurnMetric => ({
          adapter: row.adapter,
          model: row.model ?? null,
          turns: row.turns,
          medianMs: row.medianMs ?? null,
        })),
        startups: (startups.groups ?? []).map((row): ChatStartupMetric => ({
          adapter: row.adapter,
          engine: row.engine,
          model: row.model,
          turns: row.turns,
          medianMs: row.medianMs,
        })),
        serverTime: ready.serverTime ?? new Date().toISOString(),
      };
    },
  };
}

export const chatRuntime = createChatRuntimePort({ http: appHttp });
