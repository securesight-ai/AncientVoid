/**
 * EPIC-P110 T110.12 (AC-P110-13): Push nur bei `crit`, und er nennt nur die kritischen Regeln. Jeder
 * Befund meldet sich einmal; erst wenn er verschwunden war, darf er sich wieder melden.
 */
import type { NotificationDraft } from "@ancientvoid/contracts";
import type { NetzReader } from "./state.ts";

const PRUEF_TAKT_MS = 5 * 60_000;

export interface NetzGemeldet {
  alle(): readonly { key: string; host: string }[];
  merken(key: string, host: string, ts: number): void;
  vergessen(key: string): void;
}

export interface NetzPushDeps {
  reader: NetzReader;
  gemeldet: NetzGemeldet;
  melden(draft: NotificationDraft): void;
  now(): Date;
  logger: { warn(message: string, fields?: Record<string, unknown>): void };
}

export interface NetzPush {
  start(): void;
  stop(): void;
  tick(): void;
}

export function createNetzPush(deps: NetzPushDeps): NetzPush {
  let timer: ReturnType<typeof setInterval> | null = null;

  function pruefen(): void {
    const { hosts } = deps.reader.report();
    const aktuell = hosts.flatMap((h) => h.alarms.filter((a) => a.level === "crit").map((a) => ({ key: `${h.id}|${a.kind}|${a.subject}`, host: h.id, zeile: `${h.label}: ${a.kind} ${a.subject}` })));
    const bekannt = deps.gemeldet.alle();
    const neu = aktuell.filter((a) => !bekannt.some((b) => b.key === a.key));
    // Ein Host ohne Daten hat nichts „behoben“: seine Meldungen bleiben vorgemerkt.
    const stumm = new Set(hosts.filter((h) => h.error !== null).map((h) => h.id));
    for (const b of bekannt) if (!stumm.has(b.host) && !aktuell.some((a) => a.key === b.key)) deps.gemeldet.vergessen(b.key);
    if (neu.length === 0) return;
    deps.melden({
      level: "error",
      title: `Netz: kritisch (${neu.length})`,
      detail: neu.map((a) => a.zeile).join("\n").slice(0, 2000),
      kind: "netz.crit",
      messageKey: "notification.netz_crit",
      params: { count: neu.length },
    });
    for (const a of neu) deps.gemeldet.merken(a.key, a.host, deps.now().getTime());
  }

  function tick(): void {
    try {
      pruefen();
    } catch (error) {
      deps.logger.warn("netz push check failed", { error: (error instanceof Error ? error.message : String(error)).slice(0, 200) });
    }
  }

  return {
    start() {
      // Nicht sofort: nach einem Start steht der erste Abzug noch aus.
      timer ??= setInterval(tick, PRUEF_TAKT_MS);
      timer.unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
    tick,
  };
}
