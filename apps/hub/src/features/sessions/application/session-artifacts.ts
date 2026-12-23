/**
 * EPIC-P112 T112.48 — Gruppe A (Artefakte), ohne extends.
 */
import type { Ack, NormalizedEvent, SessionRecord } from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import type { ArtifactSammler, EventLog, SessionCollaborators } from "./ports.ts";

export interface SessionArtifactsDeps {
  artifacts: ArtifactSammler | undefined;
  live: Map<string, LiveSession>;
  store: EventLog;
  collaborators: SessionCollaborators;
  get: (sessionId: string) => SessionRecord | undefined;
  workdirOf: (sessionId: string) => string | undefined;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  appendCold: (record: SessionRecord, kind: string, payload: Record<string, unknown>) => Promise<void>;
  /** BUG-0443: freigegebene Ordner außerhalb des Arbeitsordners (Config `artifactImportRoots`). */
  freigegebeneWurzeln?: readonly string[];
}

export class SessionArtifacts {
  private readonly deps: SessionArtifactsDeps;

  constructor(deps: SessionArtifactsDeps) {
    this.deps = deps;
  }

  noteArtifactSignal(session: LiveSession, event: NormalizedEvent): void {
    if (event.type === "user" && (event.payload as { kind?: unknown }).kind === "session.prompt") {
      session.artifactSinceMs = Date.now() - 5000;
    }
    if (event.type === "tool_use") {
      const turn = (session.artifactTurn ??= { written: [], texts: [] });
      for (const path of this.deps.collaborators.artifacts.writtenPathsOfToolUse(event)) {
        if (turn.written.length < 500 && !turn.written.includes(path)) turn.written.push(path);
      }
    } else if (event.type === "assistant") {
      const text = (event.payload as { text?: unknown }).text;
      if (typeof text === "string" && text) {
        const turn = (session.artifactTurn ??= { written: [], texts: [] });
        turn.texts.push(text.slice(0, 20_000));
        while (turn.texts.join("").length > 200_000) turn.texts.shift();
      }
    }
  }

  async collectArtifactsAfterTurn(session: LiveSession): Promise<void> {
    const collector = this.deps.artifacts;
    if (!collector || !this.deps.live.has(session.record.id)) return;
    const turn = session.artifactTurn;
    delete session.artifactTurn;
    const untilMs = Date.now() + 1000;
    const sinceMs = session.artifactSinceMs ?? Date.parse(session.record.createdAt);
    session.artifactSinceMs = untilMs;
    if (!session.artifactHashes) {
      const earlier = await this.deps.store.replay(session.record.id);
      session.artifactHashes = new Set(
        earlier.flatMap((e) => {
          const payload = e.payload as { kind?: unknown; artifacts?: unknown };
          if (payload.kind !== "session.artifacts" || !Array.isArray(payload.artifacts)) return [];
          return payload.artifacts.flatMap((a) => {
            const hash = (a as { hash?: unknown }).hash;
            return typeof hash === "string" ? [hash] : [];
          });
        }),
      );
    }
    const result = await collector.collect({
      sessionId: session.record.id,
      root: session.workdir,
      sinceMs,
      untilMs,
      written: turn?.written ?? [],
      named: (turn?.texts ?? []).flatMap((x) => this.deps.collaborators.artifacts.namedPathsOfText(x)),
      knownHashes: session.artifactHashes,
      addedSinceRef: session.worktreeIsolated ? session.record.worktreeSha : null,
    });
    if (result.artifacts.length === 0 && result.omitted === 0 && !result.reason) return;
    await this.deps.emitSystem(session, "session.artifacts", {
      artifacts: result.artifacts,
      omitted: result.omitted,
      reason: result.reason,
    });
    for (const a of result.artifacts) if (a.hash) session.artifactHashes.add(a.hash);
    if (!collector.snapshot) return;
    for (const ref of result.artifacts) {
      if (ref.origin !== "named" || ref.attachmentId) continue;
      const saved = await collector.snapshot({
        sessionId: session.record.id,
        root: session.workdir,
        path: ref.path,
        name: ref.name,
      });
      if ("attachmentId" in saved) {
        await this.deps.emitSystem(session, "session.artifact_saved", {
          path: ref.path,
          attachmentId: saved.attachmentId,
        });
      } else {
        await this.deps.emitSystem(session, "session.artifact_save_failed", {
          path: ref.path,
          reason: saved.error,
          detail: saved.detail,
        });
      }
    }
  }

  async saveArtifact(sessionId: string, path: string, actor?: string): Promise<Ack & { attachmentId?: string }> {
    const collector = this.deps.artifacts;
    if (!collector?.snapshot) return { ok: false, detail: "Ergebnisse sind auf diesem Hub nicht eingerichtet." };
    const record = this.deps.get(sessionId);
    if (!record) return { ok: false, detail: "unknown session" };
    // BUG-0443: zuerst der Arbeitsordner der Session, dann die freigegebenen Wurzeln (Config).
    // Dazwischen gibt es nichts: ein Pfad aus dem Prompt ist kein Zugangsschlüssel.
    const wurzeln = [this.deps.workdirOf(sessionId), ...(this.deps.freigegebeneWurzeln ?? [])].filter((w): w is string => Boolean(w));
    const ziel = wurzeln.map((wurzel) => ({ wurzel, rel: this.deps.collaborators.artifacts.relativeHint(wurzel, path) })).find((kandidat) => kandidat.rel !== null);
    if (!ziel?.rel) return { ok: false, detail: "Der Pfad liegt weder im Arbeitsordner dieser Session noch in einer freigegebenen Wurzel." };
    const saved = await collector.snapshot({ sessionId, root: ziel.wurzel, path: ziel.rel });
    if (!("attachmentId" in saved)) return { ok: false, detail: saved.detail };
    const payload = { path: ziel.rel, attachmentId: saved.attachmentId, ...(actor ? { actor } : {}) };
    const session = this.deps.live.get(sessionId);
    if (session) await this.deps.emitSystem(session, "session.artifact_saved", payload);
    else await this.deps.appendCold(record, "session.artifact_saved", payload);
    return { ok: true, attachmentId: saved.attachmentId };
  }
}
