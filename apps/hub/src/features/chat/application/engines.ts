import type { ChatEnginesView } from "@ancientvoid/contracts";
import { unitOf, type EngineConfig, type UnitState } from "../domain/engines.ts";

export interface EngineHostPort {
  units(names: readonly string[]): Promise<Map<string, UnitState>>;
  start(argv: readonly string[]): Promise<void>;
}

type EngineStart = { ok: true } | { ok: false; status: 404 | 409 | 502; detail: string };

/** ADR-0199: Zustand der lokalen Modelle, ihr Start und die Auskunft an die Warteschlange. */
export interface ChatEngines {
  view(): Promise<ChatEnginesView>;
  start(id: string, actor: string): Promise<EngineStart>;
  /** Startet gerade eine Engine, auf der dieses Harness läuft? */
  starting(adapter: string): Promise<boolean>;
  /** Löst auf, sobald nichts mehr startet: Die Engine antwortet, oder der Start ist gescheitert. */
  settled(): Promise<void>;
}

/** So lange gilt ein Blick: Jeder kostet einen Prozess (BUG-0487). */
const FRESH_MS = 3_000;
const WATCH_MS = 4_000;
/** Zwischen Auftrag und erstem Lebenszeichen des Dienstes liegt ein Moment, in dem alles still aussieht. */
const GRACE_MS = 8_000;

export function createChatEngines(deps: {
  config: { adapters: readonly string[]; list: readonly EngineConfig[] } | null;
  host: EngineHostPort;
  log: (level: "info" | "warn", msg: string, fields: Record<string, unknown>) => void;
  now?: () => number;
  watchMs?: number;
}): ChatEngines {
  const list = deps.config?.list ?? [];
  const adapters = list.length > 0 ? (deps.config?.adapters ?? []) : [];
  const now = deps.now ?? Date.now;
  let units = new Map<string, UnitState>();
  let lookedAt = Number.NEGATIVE_INFINITY;
  let looking: Promise<void> | null = null;
  let ordered: { id: string; until: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: (() => void)[] = [];

  const stateOf = (engine: EngineConfig): UnitState => {
    const unit = unitOf(units, engine);
    return ordered?.id === engine.id && now() < ordered.until && unit.state === "off" ? { ...unit, state: "starting" } : unit;
  };
  const starting = (): boolean => list.some((engine) => stateOf(engine).state === "starting");
  const release = (): void => {
    const ready = waiting;
    waiting = [];
    for (const go of ready) go();
  };

  const look = (): Promise<void> => {
    if (list.length === 0 || now() - lookedAt < FRESH_MS) return Promise.resolve();
    looking ??= deps.host
      .units(list.map((engine) => engine.unit))
      .then((next) => { units = next; }, (err: unknown) => {
        units = new Map();
        deps.log("warn", "chat engines: state not readable", { err: String(err).slice(0, 300) });
      })
      .finally(() => {
        lookedAt = now();
        looking = null;
        if (starting()) watch();
      });
    return looking;
  };
  /** Solange etwas startet, schaut der Hub selbst nach: Eine wartende Frage braucht keinen offenen Chat. */
  const watch = (): void => {
    if (timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      lookedAt = Number.NEGATIVE_INFINITY;
      void look().then(() => {
        if (starting()) return watch();
        ordered = null;
        release();
      });
    }, deps.watchMs ?? WATCH_MS);
    timer.unref?.();
  };

  return {
    view: async () => {
      await look();
      return { adapters: [...adapters], engines: list.map((engine) => ({ id: engine.id, label: engine.label, ...stateOf(engine), models: { ...engine.models } })) };
    },
    start: async (id, actor) => {
      const engine = list.find((e) => e.id === id);
      if (!engine) return { ok: false, status: 404, detail: "Dieses Modell kennt der Hub nicht." };
      lookedAt = Number.NEGATIVE_INFINITY;
      await look();
      if (starting()) return { ok: false, status: 409, detail: "Es startet gerade schon ein Modell. Warte, bis es fertig ist." };
      if (stateOf(engine).state === "running") return { ok: true };
      ordered = { id, until: now() + GRACE_MS };
      try {
        await deps.host.start(engine.start);
      } catch (err) {
        ordered = null;
        release();
        deps.log("warn", "chat engine start refused", { engine: id, actor, err: String(err).slice(0, 300) });
        return { ok: false, status: 502, detail: `Der Start wurde abgelehnt: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
      }
      deps.log("info", "chat engine start ordered", { engine: id, actor });
      lookedAt = Number.NEGATIVE_INFINITY;
      watch();
      return { ok: true };
    },
    starting: async (adapter) => {
      if (!adapters.includes(adapter)) return false;
      await look();
      return starting();
    },
    settled: () => (starting() ? new Promise((resolve) => { waiting.push(resolve); }) : Promise.resolve()),
  };
}
