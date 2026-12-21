/**
 * EPIC-P117 T117.9–T117.11 / EPIC-P112 T112.128 — die Zweitmeinung am Sessions-Kern: Vorschau und Versand, der
 * Lebenszyklus eines Auftrags und der Start des isolierten Ziels (ADR-0155 §3).
 */
import type { NormalizedEvent, SessionRecord } from "@ancientvoid/contracts";
import { IsolatedTargetStarter } from "../features/sessions/application/isolated-target.ts";
import { SecondOpinionLife, type SecondOpinionTimers } from "../features/sessions/application/second-opinion-life.ts";
import { SessionSecondOpinion } from "../features/sessions/application/second-opinion.ts";
import type { SessionRuntime } from "../features/sessions/application/session-runtime.ts";
import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import type { SecondOpinionLink } from "../features/sessions/domain/session-links.ts";
import type { SessionKernelCalls } from "./session-kernel-calls.ts";
import type { SessionKernelPorts } from "./session-kernel-ports.ts";

/** ADR-0155 §3: ohne Ergebnis nach 10 Minuten endet der Auftrag (`secondOpinionTimeoutMinutes`). */
const SECOND_OPINION_TIMEOUT_MS = 10 * 60_000;

/** Die Zeitgeber des Knotens — sie halten den Hub nicht am Leben. */
const knotenTimers: SecondOpinionTimers = {
  set: (ms, fn) => {
    const timer = setTimeout(fn, ms);
    timer.unref?.();
    return timer;
  },
  clear: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

/** Ohne Häfen `undefined`: die Fläche antwortet dann laut 501. */
export function wireSessionSecondOpinion(k: SessionKernelPorts, calls: SessionKernelCalls, rt: () => SessionRuntime, opts: SessionsOptions) {
  const ports = opts.secondOpinion;
  if (!ports) return undefined;
  const { store, registry, clock } = k;
  const { live } = k.state;
  const { get, create, emitSystem, appendCold } = calls;
  const replay = (id: string) => store.replay(id);
  const featuresOf = (id: string) => registry.get(id)?.capabilities.features ?? null;
  const readBlobText = async (id: string, hash: string): Promise<string | null> => {
    try {
      return (await store.readBlob(id, hash)).toString("utf8");
    } catch {
      return null; // unlesbar → Leerstelle im Entwurf (steht unter `missing`) oder in der Antwort
    }
  };
  const journal = async (record: SessionRecord, payload: Record<string, unknown>): Promise<void> => {
    const session = live.get(record.id);
    if (session) await emitSystem(session, "session.second_opinion", payload);
    else await appendCold(record, "session.second_opinion", payload);
  };

  const target = new IsolatedTargetStarter({
    dirs: ports.dirs, sha256: ports.sha256, create, featuresOf, replay, get, emitSystem, appendCold,
    live: (id) => live.get(id),
  });
  // Bringt kein Hafen einen Starter (Tests zählen ihn), startet und begleitet der Hub das Ziel selbst.
  const starter = ports.start ?? new SecondOpinionLife({
    startTarget: (source, request, prompt, actor) => target.start(source, request, prompt, actor, { nurOffen: true }),
    get, replay, readBlobText, journal,
    list: calls.list,
    lebt: (id) => live.has(id),
    istZiel: (project) => ports.dirs.istZiel(project),
    subscribe: (id, cb) => rt().subscribeLive(id, cb),
    stop: calls.stop,
    writeBlobRef: (id, data) => rt().writeBlobRef(id, data),
    releaseDir: (path) => ports.dirs.remove(path),
    timers: opts.secondOpinionTimers ?? knotenTimers,
    clock,
    timeoutMs: opts.observability?.secondOpinionTimeoutMs ?? SECOND_OPINION_TIMEOUT_MS,
    warn: (msg, fields) => k.logger.warn(msg, fields),
  });
  const life = starter instanceof SecondOpinionLife ? starter : undefined;
  const requests = new SessionSecondOpinion({
    get, replay, readBlobText, journal, featuresOf, clock, ports, starter,
    workdirOf: calls.workdirOf,
    secretHold: calls.secretHold,
    ...(life
      ? {
          abgebrochen: (link: SecondOpinionLink, actor: string) => life.abgebrochen(link, actor),
          ausgleichen: (record: SessionRecord, events: readonly NormalizedEvent[]) => life.ausgleichen(record, events),
        }
      : {}),
  });
  return { requests, target, life };
}
