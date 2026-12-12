import { BLOB_HASH_PREFIX } from "@ancientvoid/contracts";
import { SwarmCoordinator, type SwarmSessionPort } from "../application/coordinator.ts";
import { swarmIo } from "../application/io-defaults.ts";
import type { SwarmIo, SwarmSessionsPort } from "../application/ports.ts";
import { SwarmStore } from "../application/store.ts";

export interface HubSwarm {
  store: SwarmStore;
  coordinator: SwarmCoordinator;
  ready: Promise<void>;
}

/** Sitzungs-Port des Koordinators; eigene Funktion, damit `lastAssistant` ohne Hub-Schleife prüfbar ist. */
export function createSwarmSessionPort(deps: { sessions: SwarmSessionsPort }): SwarmSessionPort {
  return {
    async create(spec, actor) {
      const record = await deps.sessions.create(
        {
          adapter: spec.adapter,
          project: spec.project,
          prompt: spec.prompt,
          ...(spec.model ? { model: spec.model } : {}),
          ...(spec.workspaceMode ? { workspaceMode: spec.workspaceMode } : {}),
          ...(spec.title ? { title: spec.title } : {}),
        },
        actor,
        // EPIC-P97: a person's goal is held at the swarm route; the rest is the coordinator's text.
        { allowSecrets: true },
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
      const lastEvent = events.findLast((e) => e.type === "assistant");
      if (!lastEvent) return null;
      const raw = (lastEvent.payload as { text?: unknown }).text;
      // Payload > 4 KiB lagert der EventStore als Blob aus (payload = Vorschau);
      // ohne Nachladen sah der Koordinator nur die 300-Zeichen-Summary, und jeder
      // längere Plan endete als plan_unreadable.
      const fromBlob = typeof raw === "string" ? null : await readBlobText(deps.sessions, sessionId, lastEvent.blobRef);
      // Nicht jeder Harness schreibt payload.text (dummy: n/adapter) — die
      // Event-Summary ist die ehrliche Ergebnisvorschau, nie erfunden.
      const last = typeof raw === "string" ? raw : (fromBlob ?? lastEvent.summary ?? "(Assistant-Antwort ohne Text)");
      return { text: last, bytes: Buffer.byteLength(last, "utf8"), blobRef: null };
    },
    async writeBlob(sessionId, text) {
      return deps.sessions.writeBlobRef(sessionId, text);
    },
  };
}

async function readBlobText(sessions: SwarmSessionsPort, sessionId: string, blobRef: string | null | undefined): Promise<string | null> {
  const hash = blobRef?.startsWith(BLOB_HASH_PREFIX) ? blobRef.slice(BLOB_HASH_PREFIX.length) : null;
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return null;
  try {
    const text = (JSON.parse((await sessions.readBlob(sessionId, hash)).toString("utf8")) as { text?: unknown }).text;
    return typeof text === "string" ? text : null;
  } catch {
    return null;
  }
}

/** P40/P41 teilen einen Ausführungseigentümer (ADR-0065); Run→Team→Swarm (ADR-0077/0123). */
export function createHubSwarm(deps: { sessions: SwarmSessionsPort; dataDir?: string; io?: SwarmIo }): HubSwarm {
  const io = deps.io ?? swarmIo();
  const port = createSwarmSessionPort(deps);

  const store = new SwarmStore(deps.dataDir ?? ".", io);
  const coordinator = new SwarmCoordinator(store, port, { pollMs: 2000, io });
  const ready = store.init().then(() => coordinator.recover()).then(() => coordinator.startLoop());
  return { store, coordinator, ready };
}
