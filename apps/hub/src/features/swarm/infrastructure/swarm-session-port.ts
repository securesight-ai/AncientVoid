import { assistantMessages } from "@ancientvoid/contracts";
import type { SwarmSessionPort } from "../application/coordinator.ts";
import type { SwarmSessionsPort } from "../application/ports.ts";
import { assistantText, blobHashFromRef, unpackAssistantBlob } from "../domain/assistant-text.ts";

/** Sitzungs-Port des Koordinators; eigene Funktion, damit `lastAssistant` ohne Hub-Schleife prüfbar ist. */
export function createSwarmSessionPort(deps: { sessions: SwarmSessionsPort }): SwarmSessionPort {
  return {
    async create(spec, actor) {
      const record = await deps.sessions.create(
        {
          adapter: spec.adapter,
          project: spec.project,
          ...(spec.skill && { args: { skill: spec.skill } }),
          prompt: spec.prompt,
          ...(spec.model ? { model: spec.model } : {}),
          ...(spec.workspaceMode ? { workspaceMode: spec.workspaceMode } : {}),
          ...(spec.title ? { title: spec.title } : {}),
        },
        actor,
        // EPIC-P97: a person's goal is held at the swarm route; the rest is the coordinator's text.
        { allowSecrets: true, requireSkill: !!spec.skill },
      );
      return { id: record.id };
    },
    async steer(sessionId, prompt, actor) {
      return deps.sessions.steer(sessionId, { kind: "prompt", text: prompt }, actor, { allowSecrets: true });
    },
    async stop(sessionId, actor) {
      return deps.sessions.stop(sessionId, actor);
    },
    async status(sessionId) {
      return deps.sessions.get(sessionId)?.status ?? null;
    },
    async lastAssistant(sessionId) {
      if (!deps.sessions.get(sessionId)) return null;
      const events = await deps.sessions.tail(sessionId, 0, 10_000);
      // BUG-0471: die letzte Antwort ist eine Nachricht aus ihren Abschnitten.
      const lastEvent = assistantMessages(events).findLast((e) => e.type === "assistant");
      if (!lastEvent) return null;
      const raw = (lastEvent.payload as { text?: unknown }).text;
      // Payload > 4 KiB lagert der EventStore als Blob aus (payload = Vorschau);
      // ohne Nachladen sah der Koordinator nur die 300-Zeichen-Summary, und jeder
      // längere Plan endete als plan_unreadable.
      const fromBlob = typeof raw === "string" ? null : await readBlobText(deps.sessions, sessionId, lastEvent.blobRef);
      const last = assistantText(raw, fromBlob, lastEvent.summary);
      return { text: last, bytes: Buffer.byteLength(last, "utf8"), blobRef: null, seq: lastEvent.seq };
    },
    async writeBlob(sessionId, text) {
      return deps.sessions.writeBlobRef(sessionId, text);
    },
  };
}

async function readBlobText(sessions: SwarmSessionsPort, sessionId: string, blobRef: string | null | undefined): Promise<string | null> {
  const hash = blobHashFromRef(blobRef);
  if (!hash) return null;
  try {
    return unpackAssistantBlob((await sessions.readBlob(sessionId, hash)).toString("utf8"));
  } catch {
    return null;
  }
}
