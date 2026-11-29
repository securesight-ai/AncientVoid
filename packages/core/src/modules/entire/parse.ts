import { z } from "zod";
import type { EntireChange, EntireCheckpointSession, EntireGate, EntireTimelineEntry, EntireTrail } from "@ancientvoid/contracts";

/**
 * ADR-0130: JSON der Entire-CLI (Stand 0.13.5) → Vertrag. Unbekannte Felder
 * sind erlaubt; fehlt ein benötigtes, wirft der Parser (Regel 6).
 */
const clip = (s: string, max = 300): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const text = (s: string | null | undefined, max?: number): string | undefined => (s ? clip(s, max) : undefined);
/** Die Oberfläche verlinkt nur https. */
const link = (s: string | null | undefined): string | undefined => (s?.startsWith("https://") ? clip(s, 500) : undefined);
/** Lässt fehlende Werte ganz weg (`exactOptionalPropertyTypes`). */
const defined = <T extends object>(o: { [K in keyof T]: T[K] | undefined }): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

const str = z.string();
const opt = z.string().nullish();
const num = z.number().nullish();

const TrailList = z.object({
  items: z.array(z.object({ id: str, number: z.number().int().positive(), title: str, body: opt, status: str, phase: opt, url: opt, createdAt: opt, lastActivityAt: opt })),
  nextPageToken: opt,
});

const Gate = z.object({
  gate_key: str,
  gate_type: str,
  blocking: z.boolean(),
  status: str,
  outcome: opt,
  rationale: opt,
  finding_count: num,
  reviewers: z.array(z.object({ login: str, state: str })).nullish(),
});

const TrailDetail = z.object({
  id: str,
  changes: z
    .array(z.object({
      number: z.number().int(),
      repository: opt,
      branch: str,
      base: opt,
      status: str,
      url: opt,
      readyForReview: z.boolean().nullish(),
      mergeability: z.object({ mergeable: z.boolean(), gates: z.array(Gate).nullish() }).nullish(),
    }))
    .nullish(),
});

const Timeline = z.object({ items: z.array(z.unknown()).nullable(), incomplete: z.boolean().nullish(), nextPageToken: opt });

const TimelineItem = z.object({
  kind: str,
  occurredAt: str,
  actor: z.object({ login: opt, actorId: opt }).nullish(),
  title: opt,
  commitSha: opt,
  additions: num,
  deletions: num,
  findingCount: num,
  approvalStatus: opt,
  agents: z.array(str).nullish(),
});

const Checkpoint = z.object({
  checkpoint_id: str,
  branch: opt,
  sessions: z.array(z.object({
    session_id: str,
    agent: opt,
    model: opt,
    created_at: opt,
    token_usage: z.object({ input_tokens: num, output_tokens: num, cache_read_tokens: num, cache_creation_tokens: num, api_call_count: num }).nullish(),
  })),
});

export function parseTrailNumber(raw: unknown): number {
  return z.object({ number: z.number().int().positive() }).parse(raw).number;
}

export type TrailHead = Omit<EntireTrail, "changes">;

export function parseTrailList(raw: unknown): { trails: TrailHead[]; truncated: boolean } {
  const page = TrailList.parse(raw);
  return {
    truncated: Boolean(page.nextPageToken),
    trails: page.items.map((t) => defined<TrailHead>({
      id: t.id,
      number: t.number,
      title: clip(t.title),
      intent: clip(t.body ?? "", 2_000),
      status: clip(t.status, 40),
      phase: text(t.phase, 40),
      url: link(t.url),
      updatedAt: text(t.lastActivityAt ?? t.createdAt, 40),
    })),
  };
}

const gate = (g: z.infer<typeof Gate>): EntireGate => defined<EntireGate>({
  key: clip(g.gate_key, 100),
  type: clip(g.gate_type, 40),
  blocking: g.blocking,
  status: clip(g.status, 40),
  outcome: text(g.outcome, 40),
  rationale: text(g.rationale, 500),
  findings: g.finding_count ?? undefined,
  reviewers: g.reviewers?.slice(0, 20).map((r) => ({ login: clip(r.login, 100), state: clip(r.state, 40) })),
});

/** Nur die Branches dieses Repos; Einträge ohne Repo-Angabe zählen dazu. */
export function parseTrailChanges(raw: unknown, repoName: string): EntireChange[] {
  const wanted = repoName.toLowerCase();
  return (TrailDetail.parse(raw).changes ?? [])
    .filter((c) => !c.repository || c.repository.toLowerCase().split("/").at(-1) === wanted)
    .map((c) => defined<EntireChange>({
      number: c.number,
      branch: clip(c.branch),
      base: text(c.base),
      status: clip(c.status, 40),
      url: link(c.url),
      readyForReview: c.readyForReview ?? undefined,
      mergeable: c.mergeability?.mergeable,
      gates: c.mergeability?.gates?.slice(0, 30).map(gate),
    }));
}

export function parseTimeline(raw: unknown, max: number): { entries: EntireTimelineEntry[]; incomplete: boolean; truncated: boolean } {
  const page = Timeline.parse(raw);
  const items = page.items ?? [];
  return {
    incomplete: page.incomplete === true,
    truncated: Boolean(page.nextPageToken) || items.length > max,
    // Ein unbekannter Eintrag verdeckt die übrigen nicht, bleibt aber sichtbar.
    entries: items.slice(0, max).map((item) => {
      const parsed = TimelineItem.safeParse(item);
      if (!parsed.success) {
        const head = (typeof item === "object" && item !== null ? item : {}) as { kind?: unknown; occurredAt?: unknown };
        return { kind: typeof head.kind === "string" ? clip(head.kind, 60) : "unbekannt", at: typeof head.occurredAt === "string" ? clip(head.occurredAt, 40) : "", unreadable: true as const };
      }
      const e = parsed.data;
      return defined<EntireTimelineEntry>({
        kind: clip(e.kind, 60),
        at: clip(e.occurredAt, 40),
        actor: text(e.actor?.login ?? e.actor?.actorId, 100),
        title: text(e.title),
        commitSha: text(e.commitSha, 64),
        additions: e.additions ?? undefined,
        deletions: e.deletions ?? undefined,
        findings: e.findingCount ?? undefined,
        approval: text(e.approvalStatus, 40),
        agents: e.agents?.slice(0, 10).map((a) => clip(a, 60)),
      });
    }),
  };
}

export function parseCheckpoint(raw: unknown): { id: string; branch?: string; sessions: EntireCheckpointSession[] } {
  const cp = Checkpoint.parse(raw);
  return defined<{ id: string; branch?: string; sessions: EntireCheckpointSession[] }>({
    id: clip(cp.checkpoint_id, 64),
    branch: text(cp.branch),
    sessions: cp.sessions.slice(0, 50).map((s) => defined<EntireCheckpointSession>({
      sessionId: clip(s.session_id, 100),
      agent: clip(s.agent ?? "unbekannt", 60),
      model: clip(s.model ?? "unbekannt", 100),
      createdAt: text(s.created_at, 40),
      tokens: s.token_usage
        ? {
            input: s.token_usage.input_tokens ?? 0,
            output: s.token_usage.output_tokens ?? 0,
            cacheRead: s.token_usage.cache_read_tokens ?? 0,
            cacheCreation: s.token_usage.cache_creation_tokens ?? 0,
            apiCalls: s.token_usage.api_call_count ?? 0,
          }
        : undefined,
    })),
  });
}
