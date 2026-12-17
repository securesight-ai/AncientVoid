/**
 * EPIC-P117 T117.11: die Häfen des Lebenszyklus (ADR-0155 §3) an der Laufzeit der Sessions — Journal,
 * Abo, Stopp, Blob und das Ziel-Verzeichnis. Nur Verdrahtung innerhalb des Features.
 */
import type { SessionRecord } from "@ancientvoid/contracts";
import type { SecondOpinionLifeDeps, SecondOpinionTimers } from "./second-opinion-life.ts";
import type { SecondOpinionPorts } from "./second-opinion-ports.ts";
import type { SessionRuntime } from "./session-runtime.ts";
import type { SessionsOptions } from "./sessions-options.ts";

/** Die Zeitgeber des Knotens — sie halten den Hub nicht am Leben. */
const knotenTimers: SecondOpinionTimers = {
  set: (ms, fn) => {
    const timer = setTimeout(fn, ms);
    timer.unref?.();
    return timer;
  },
  clear: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

export function secondOpinionLifeDeps(rt: SessionRuntime, opts: Pick<SessionsOptions, "secondOpinionTimers">, ports: SecondOpinionPorts): SecondOpinionLifeDeps {
  return {
    startTarget: (source, request, prompt, actor) => rt.startIsolatedTarget(source, request, prompt, actor, { nurOffen: true }),
    get: (id) => rt.get(id),
    replay: (id) => rt.store.replay(id),
    readBlobText: async (id, hash) => {
      try {
        return (await rt.store.readBlob(id, hash)).toString("utf8");
      } catch {
        return null; // unlesbar → Leerstelle in der Antwort
      }
    },
    journal: async (record: SessionRecord, payload: Record<string, unknown>) => {
      const live = rt.live.get(record.id);
      if (live) await rt.emitSystem(live, "session.second_opinion", payload);
      else await rt.appendCold(record, "session.second_opinion", payload);
    },
    subscribe: (id, cb) => rt.subscribeLive(id, cb),
    stop: (id, actor) => rt.stop(id, actor),
    writeBlobRef: (id, data) => rt.writeBlobRef(id, data),
    releaseDir: (path) => ports.dirs.remove(path),
    timers: opts.secondOpinionTimers ?? knotenTimers,
    warn: (msg, fields) => rt.logger.warn(msg, fields),
  };
}
