/**
 * Die eigene Spracherkennung (ADR-0195): einrichten, bei Bedarf starten, Auskunft geben. Wunsch und Stand liegen auf der Platte; ein
 * Neustart des Hubs macht dort weiter, wo der Download stand.
 */
import type { SttEngineProblem, SttEngineStatus } from "@ancientvoid/contracts";
import { engineFor, type EngineCatalog } from "../domain/engine-catalog.ts";
import { sectionsOf } from "../domain/sections.ts";
import { wavOf } from "../domain/wav.ts";
import { EngineError, type EngineFiles, type EngineProcess, type InstalledEngine } from "./engine-ports.ts";
import type { TimerHandle, Timers } from "./ports.ts";

export interface SttEngineDeps {
  catalog: EngineCatalog;
  machine: { platform: string; arch: string; memoryBytes: number };
  files: EngineFiles;
  process: EngineProcess;
  timers: Timers;
  nowMs(): number;
  log(message: string, fields?: Record<string, unknown>): void;
}

export interface SttEngine {
  /** `other`: die Erkennung, die der Betreiber sonst eingetragen hat. */
  status(other: string | null): SttEngineStatus;
  /** Name der Erkennung, wenn sie benutzbar ist. */
  ready(): string | null;
  install(): void;
  cancel(): void;
  remove(): Promise<void>;
  warm(): void;
  recognise(samples: Int16Array, language: string): Promise<string>;
  /** Eine ganze Aufnahme, Abschnitt für Abschnitt. */
  transcribe(samples: Int16Array, language: string): Promise<string>;
  start(): void;
  stop(): Promise<void>;
}

/** Nach so vielen gescheiterten Erkennungen hintereinander gilt sie eine Weile als kaputt, und das Diktat nimmt den Ausweichweg. */
const GIVE_UP_AFTER = 3;
const REST_MS = 5 * 60_000;
/** War das Netz weg, versucht der Hub es von selbst wieder; der Download geht dann dort weiter, wo er stand. */
const RETRY_MS = 10 * 60_000;

export function createSttEngine(deps: SttEngineDeps): SttEngine {
  const { catalog, files } = deps;
  const fit = engineFor(catalog, deps.machine);
  let running: AbortController | null = null;
  let doneBytes = 0;
  let problem: SttEngineProblem | null = null;
  let failures = 0;
  let restUntil = 0;
  let retry: TimerHandle | undefined;

  function current(): InstalledEngine | null {
    const installed = files.installed();
    // Das Manifest liegt schon vor dem Aufräumen und dem Zurücksetzen des Fehlerzählers vor.
    // Bis dahin darf nur die bisherige Fassung Diktate annehmen.
    return running && installed?.version === catalog.version ? null : installed;
  }
  const resting = (): boolean => deps.nowMs() < restUntil;

  function install(): void {
    if (running || !fit.ok) return;
    deps.timers.clear(retry);
    if (current()?.version === catalog.version) {
      // „Noch einmal versuchen“ nach Abstürzen: Dateien sind da, nur die Pause endet. Wer sie
      // vorher abbestellt hat, bestellt sie hiermit zurück — sonst gilt der Wunsch nicht mehr.
      files.setWanted(true);
      problem = null;
      restUntil = 0;
      return;
    }
    const controller = new AbortController();
    running = controller;
    problem = null;
    files.setWanted(true);
    doneBytes = files.doneBytes(fit.plan);
    deps.log("Spracherkennung: Einrichtung beginnt", { label: fit.plan.label, doneBytes, totalBytes: fit.plan.totalBytes });
    files.install(fit.plan, catalog.version, controller.signal, (bytes) => { doneBytes = bytes; }).then(
      async () => {
        // Eine ältere Fassung läuft womöglich noch.
        await deps.process.stop();
        failures = 0;
        restUntil = 0;
        deps.log("Spracherkennung: eingerichtet", { label: fit.plan.label });
      },
      (cause: unknown) => {
        if (controller.signal.aborted) return;
        problem = cause instanceof EngineError ? cause.problem : "other";
        if (problem === "network") retry = deps.timers.set(install, RETRY_MS);
        deps.log("Spracherkennung: Einrichtung gescheitert", { problem, cause: cause instanceof Error ? cause.message : String(cause) });
      },
    ).finally(() => { if (running === controller) running = null; });
  }

  async function recognise(samples: Int16Array, language: string): Promise<string> {
    const engine = current();
    if (!engine) throw new EngineError("other", "nicht eingerichtet");
    try {
      const text = await deps.process.recognise(engine, wavOf(samples), language);
      failures = 0;
      return text.replace(/\s+/g, " ").trim();
    } catch (cause) {
      failures += 1;
      if (failures >= GIVE_UP_AFTER) {
        failures = 0;
        problem = cause instanceof EngineError ? cause.problem : "other";
        restUntil = deps.nowMs() + REST_MS;
      }
      deps.log("Spracherkennung: Erkennung gescheitert", { cause: cause instanceof Error ? cause.message : String(cause) });
      throw cause;
    }
  }

  function halt(): void {
    deps.timers.clear(retry);
    running?.abort();
    running = null;
  }

  function cancel(): void {
    files.setWanted(false);
    halt();
    problem = null;
  }

  return {
    status(other) {
      const installed = current();
      const base = { engine: installed?.label ?? (fit.ok ? fit.plan.label : catalog.large.label), small: installed?.small ?? (fit.ok && fit.plan.small), totalBytes: fit.ok ? fit.plan.totalBytes : 0, other };
      if (installed && !resting()) return { ...base, state: "ready", doneBytes: base.totalBytes, problem: null };
      if (installed) return { ...base, state: "failed", doneBytes: base.totalBytes, problem };
      if (!fit.ok) return { ...base, state: "unsupported", doneBytes: 0, problem: fit.problem };
      if (running) return { ...base, state: "installing", doneBytes, problem: null };
      return { ...base, state: problem ? "failed" : "missing", doneBytes: files.doneBytes(fit.plan), problem };
    },
    ready: () => (resting() ? null : (current()?.label ?? null)),
    install,
    cancel,
    async remove() {
      cancel();
      await deps.process.stop();
      await files.remove();
    },
    warm() {
      const engine = current();
      if (engine && !resting()) deps.process.warm(engine);
    },
    recognise,
    async transcribe(samples, language) {
      const texts: string[] = [];
      for (const section of sectionsOf(samples)) texts.push(await recognise(section.samples, language));
      return texts.filter(Boolean).join(" ");
    },
    start() {
      if (files.wanted()) install();
    },
    async stop() {
      halt();
      await deps.process.stop();
    },
  };
}
