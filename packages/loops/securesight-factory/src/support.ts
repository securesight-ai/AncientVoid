import { execFile, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { LOOP_NEW, spawnArgv } from "@ancientvoid/contracts";
import type { HealthReport, LoopCapabilities, LoopIo } from "@ancientvoid/contracts";
import { under } from "./files.ts";

/** Standard-Modellauswahl je Provider (factory-Policy 2026-10); via
 * `loops[].config.models` in hub.config.json ersetzbar. Der Wert „provider/model“
 * wird beim Anbinden in den Projekt-Override `policies/modell-routing.json`
 * geschrieben — der factory-eigene, dokumentierte Mechanismus (routing.py),
 * kein Eingriff in die Factory-Installation. */
export const DEFAULT_MODELS: Record<"anthropic" | "zai", string[]> = {
  anthropic: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
  // Neuestes GLM zuerst (Nutzerentscheid 30.11.2026: glm-5.4, live „OK“ über maki, dsh und omp); der Flash-Tier bleibt bei 5.3, ein 5.4-Flash gibt es nicht.
  zai: ["glm-5.4", "glm-5.3-flash"],
};
const PROVIDER_LABEL: Record<"anthropic" | "zai", string> = { anthropic: "Anthropic", zai: "Z.ai" };

export const capabilitiesFor = (models: Record<"anthropic" | "zai", string[]>): LoopCapabilities => ({
  agents: "external",
  intake: ["backlog"],
  modes: [],
  riskyModes: [],
  orchestrators: ["self", "hermes"],
  controls: [],
  gates: ["gates"],
  asks: "none",
  options: [
    { key: "epic", label: "Hermes-Epic", kind: "text", placeholder: "nur mit Orchestrator hermes, z. B. epic-12" },
    { key: "anbindung", label: "Anbindung", kind: "select", choices: [{ value: "bestehend", label: "bestehendes Factory-Projekt beobachten" }, { value: LOOP_NEW, label: "Factory-Projekt anlegen/rekonfigurieren (factory init)" }] },
  ],
  onboarding: {
    optionKey: "anbindung",
    label: "Factory-Projekt einrichten (factory init)",
    fields: [
      { key: "root", label: "Projektpfad (absolut)", kind: "text", required: true, placeholder: "/pfad/zum/projekt", prefill: "project" },
      { key: "prd", label: "PRD (Datei/Ordner, optional)", kind: "text", placeholder: "/pfad/zur/prd.md" },
      { key: "modus", label: "Betriebsmodus", kind: "select", required: true, choices: [{ value: "a", label: "a — merged automatisch (Außenwirkung)" }, { value: "b", label: "b" }] },
      { key: "provider", label: "Provider", kind: "select", required: true, choices: [{ value: "anthropic", label: "Anthropic" }, { value: "zai", label: "Z.ai" }] },
      // Nutzerwunsch 2026-10-30: Modell out of the box im Hub wählbar — ohne
      // Änderung an der factory-CLI. Wahl überschreibt ggf. den Provider.
      {
        key: "modell",
        label: "Modell",
        kind: "select",
        choices: [{ value: "", label: "Standard-Routing der Factory" }, ...(Object.keys(models) as ("anthropic" | "zai")[]).flatMap((p) => models[p].map((m) => ({ value: `${p}/${m}`, label: `${m} (${PROVIDER_LABEL[p]})` })))],
      },
    ],
    // AC-P26-9: Harness-Wahl (claude|maki) bleibt ausgeblendet, bis die installierte factory-CLI
    // Fähigkeiten meldet (factory capabilities --json, Schnittstellenwunsch 1) — kein Rateversuch aus der Version.
    notes: ["Harness-Wahl der Factory-Worker (unabhängig vom Hub-Treiber): ausgeblendet — die installierte factory-CLI meldet keine Fähigkeiten („factory capabilities“ fehlt noch)."],
  },
});

/** Pfad zur Standard-Policy der installierten Factory: der Shim der nicht
 * editierbaren Installation trägt FACTORY_HOME in Zeile 3; daneben fallback
 * die editable Installation (policies/ neben der Binärdatei). */
export function factoryPolicySource(factoryBin: string): string | null {
  const quote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;
  let bin = factoryBin;
  try {
    bin = execFileSync("sh", ["-c", `command -v -- ${quote(factoryBin)} 2>/dev/null || printf %s ${quote(factoryBin)}`], { encoding: "utf8" }).trim().split("\n")[0] || factoryBin;
  } catch {
    /* Pfad bleibt wie konfiguriert */
  }
  try {
    const home = readFileSync(bin, "utf8").match(/^FACTORY_HOME='([^']+)'/m);
    if (home) return join(home[1]!, "policies", "modell-routing.json");
  } catch {
    /* keine lesbare Binärdatei — editable Layout versuchen */
  }
  for (const candidate of [join(dirname(bin), "..", "policies", "modell-routing.json"), join(dirname(bin), "policies", "modell-routing.json")]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export const FAST_MS = 2000;
export const KEEP_KEYS = 40;
export const TRANSCRIPT_SCHEMAS = ["1", "2"];
export const MAX_LINES_PER_POLL = 200;
export const KEEP_NOTIFIED = 200;
export const EPIC_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

export interface Cursor {
  offsets: Record<string, number>;
  notified: string[];
  /** K7: schon Gemeldetes (Dedupe-Schlüssel) überlebt einen Hub-Neustart, damit nichts doppelt kommt. */
  last: Record<string, string>;
}

export interface Run {
  root: string;
  mode: "repo" | "project";
  orchestrator: "self" | "hermes";
  epic: string | null;
  cursor: Pick<Cursor, "offsets" | "notified">;
  timers: NodeJS.Timeout[];
  closeWatch: (() => void) | null;
  busy: { slow: boolean; fast: boolean };
  /** Erster Durchlauf ohne gespeicherte Position: vorhandene Transcripts nur ab jetzt, spätere Dateien von vorn. */
  seeding: boolean;
  closed: boolean;
  /** Projektmodus: `factory progress show` war im letzten Takt lesbar — nur dann darf eine andere Quelle `healthy` setzen. */
  progressOk: boolean;
  health: HealthReport;
  last: Map<string, string>;
  io: LoopIo;
}

export interface Supervisor {
  exit: number;
  json: Record<string, unknown> | null;
  error?: string;
}

export function runSupervisor(python: string, root: string): Promise<Supervisor> {
  return new Promise((resolve) => {
    execFile(python, [under(root, "scripts", "betrieb.py"), "supervisor-status", "--json"], { cwd: root, timeout: 15_000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      const exit = err ? (typeof (err as { code?: unknown }).code === "number" ? ((err as { code: number }).code) : -1) : 0;
      let json: Record<string, unknown> | null = null;
      try {
        const parsed: unknown = JSON.parse(stdout);
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) json = parsed as Record<string, unknown>;
      } catch {
        /* Fehlerfall unten */
      }
      resolve({ exit, json, ...(exit === -1 ? { error: (stderr || String(err)).slice(0, 200) } : {}) });
    });
  });
}

/** Vertrag v1 (docs/factory-schnittstelle.md): stdout ist genau eine JSON-Zeile; stderr ist Menschencheckliste. */
export function runFactory(bin: string, root: string, args: string[]): Promise<Supervisor> {
  return new Promise((resolve) => {
    const start = spawnArgv(bin, args);
    execFile(start.file, start.args, { cwd: root, timeout: 15_000, maxBuffer: 1024 * 1024, ...(start.shell ? { shell: true } : {}) }, (err, stdout, stderr) => {
      const exit = err ? (typeof (err as { code?: unknown }).code === "number" ? ((err as { code: number }).code) : -1) : 0;
      let json: Record<string, unknown> | null = null;
      try {
        const parsed: unknown = JSON.parse(stdout);
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) json = parsed as Record<string, unknown>;
      } catch {
        /* Fehlerfall unten */
      }
      resolve({ exit, json, ...(exit !== 0 ? { error: (stderr || String(err)).slice(0, 200) } : {}) });
    });
  });
}

export const s = (x: unknown, max = 200): string | undefined => (typeof x === "string" ? (x.length > max ? `${x.slice(0, max - 1)}…` : x) : undefined);
export const n = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : undefined);
export const obj = (x: unknown): Record<string, unknown> => (typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
export const compact = <T extends Record<string, unknown>>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/**
 * ADR-0038: beobachtet EIN securesight-factory-Projekt (Option `project` = Projektwurzel). Der Hub liest nur:
 * `scripts/betrieb.py supervisor-status --json`, `.harness/notify`, `.harness/transcript`, `.factory/progress.json` (früher `.harnez/`)
 * und bei Orchestrator `hermes` den Zustand unter `~/.hermes/ralph`. Er schreibt nichts in das Projekt
 * (der Supervisor darf nur lesen und eskalieren; Fortsetzen bleibt Sache der Person).
 * Konfiguration: `python` (Standard python3), `pollMs` (Supervisor, Standard 15000), `hermesDir`.

/** Die Einstellungen des Connectors (aus `config`), die die Abfragen lesen. */
export interface FactoryEnv {
  python: string;
  factoryBin: string;
  staleAfterS: number;
  hermesDir: string;
}
