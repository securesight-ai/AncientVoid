/**
 * EPIC-P117 — die Zweitmeinung am Runtime-Kernel: die Häfen (T117.9), der Lebenszyklus (T117.11) und
 * der Start des isolierten Ziels (T117.10). Nur Verdrahtung innerhalb des Features. Aus
 * session-runtime-bootstrap.ts gezogen, der nach der Zusammenführung mit dem Führungswechsel
 * (T117.14) über der 400-Zeilen-Grenze von check:max-lines lag.
 */
import type { NormalizedEvent, SessionRecord } from "@ancientvoid/contracts";
import type { Clock } from "../domain/clock.ts";
import type { SecondOpinionLink } from "../domain/session-links.ts";
import { IsolatedTargetStarter } from "./isolated-target.ts";
import { SecondOpinionLife } from "./second-opinion-life.ts";
import { secondOpinionLifeDeps } from "./second-opinion-life-binding.ts";
import { SessionSecondOpinion } from "./second-opinion.ts";
import type { SessionRuntime } from "./session-runtime.ts";
import type { SessionsOptions } from "./sessions-options.ts";

/** Setzt `secondOpinionUC`, `secondOpinionLifeUC` und `isolatedTargetUC` — ohne Häfen bleibt die Fläche laut 501. */
export function bootstrapSecondOpinion(rt: SessionRuntime, opts: SessionsOptions, clock: Clock): void {
  // EPIC-P117 T117.11: bringt kein Hafen einen Starter (Tests zählen ihn), startet und begleitet der Hub das Ziel selbst.
  const secondOpinionStarter = opts.secondOpinion && (opts.secondOpinion.start ?? new SecondOpinionLife(secondOpinionLifeDeps(rt, opts, clock, opts.secondOpinion)));
  const secondOpinionLife = secondOpinionStarter instanceof SecondOpinionLife ? secondOpinionStarter : undefined;
  // EPIC-P117 T117.9: die Häfen der Zweitmeinung kommen aus der Composition; ohne sie bleibt die Fläche laut 501.
  rt.secondOpinionUC = opts.secondOpinion
    ? new SessionSecondOpinion({
        get: (id) => rt.get(id),
        replay: (id) => rt.store.replay(id),
        readBlobText: async (id, hash) => {
          try {
            return (await rt.store.readBlob(id, hash)).toString("utf8");
          } catch {
            return null; // unlesbar → Leerstelle im Entwurf, steht unter `missing`
          }
        },
        workdirOf: (id) => rt.workdirOf(id),
        featuresOf: (id) => rt.registry.get(id)?.capabilities.features ?? null,
        secretHold: (input) => rt.secretHold(input),
        journal: async (record, payload) => {
          const live = rt.live.get(record.id);
          if (live) await rt.emitSystem(live, "session.second_opinion", payload);
          else await rt.appendCold(record, "session.second_opinion", payload);
        },
        clock,
        ports: opts.secondOpinion,
        ...(secondOpinionStarter ? { starter: secondOpinionStarter } : {}),
        ...(secondOpinionLife
          ? {
              abgebrochen: (link: SecondOpinionLink, actor: string) => secondOpinionLife.abgebrochen(link, actor),
              ausgleichen: (record: SessionRecord, events: readonly NormalizedEvent[]) => secondOpinionLife.ausgleichen(record, events),
            }
          : {}),
      })
    : undefined;
  // EPIC-P117 T117.10 (ADR-0155 §3): der Start des isolierten Ziels — nur mit Häfen der Zweitmeinung, sonst laut 501 an der Fassade.
  rt.secondOpinionLifeUC = secondOpinionLife;
  rt.isolatedTargetUC = opts.secondOpinion
    ? new IsolatedTargetStarter({
        dirs: opts.secondOpinion.dirs,
        sha256: opts.secondOpinion.sha256,
        create: (spec, actor, options) => rt.create(spec, actor, options),
        featuresOf: (id) => rt.registry.get(id)?.capabilities.features ?? null,
        replay: (id) => rt.store.replay(id),
        get: (id) => rt.get(id),
        live: (id) => rt.live.get(id),
        emitSystem: (session, kind, payload) => rt.emitSystem(session, kind, payload),
        appendCold: (record, kind, payload) => rt.appendCold(record, kind, payload),
      })
    : undefined;
}
