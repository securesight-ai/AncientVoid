import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawnArgv } from "@ancientvoid/contracts";
import type { Ack, AdapterContext, HealthReport, LoopConnector, LoopControlInput, LoopIo, LoopOnboardResult, LoopStartSpec, SessionHandle } from "@ancientvoid/contracts";
import { under } from "./files.ts";
import { DEFAULT_MODELS, EPIC_PATTERN, FAST_MS, capabilitiesFor, factoryPolicySource } from "./support.ts";
import type { Cursor, Run } from "./support.ts";
import { createPolls } from "./polls.ts";

export function createLoopConnector(config: Readonly<Record<string, unknown>> = {}): LoopConnector {
  const runs = new Map<string, Run>();
  const python = typeof config.python === "string" && config.python ? config.python : "python3";
  const factoryBin = typeof config.factory === "string" && config.factory ? config.factory : "factory";
  // Modellauswahl des Anbindungs-Formulars (Nutzerwunsch 2026-10-30):
  // `loops[].config.models` überschreibt die Standardliste je Provider.
  const models: Record<"anthropic" | "zai", string[]> = {
    anthropic: [...DEFAULT_MODELS.anthropic],
    zai: [...DEFAULT_MODELS.zai],
  };
  if (config.models !== null && typeof config.models === "object" && !Array.isArray(config.models)) {
    for (const p of ["anthropic", "zai"] as const) {
      const list = (config.models as Record<string, unknown>)[p];
      if (Array.isArray(list) && list.length > 0 && list.every((m) => typeof m === "string" && m.trim())) models[p] = list.map((m) => (m as string).trim());
    }
  }
  const CAPABILITIES = capabilitiesFor(models);
  // Obergrenze 30 s: AC-P19-4 verlangt `loop.broken` bei Watchdog-Ausfall in unter 60 s.
  const pollMs = typeof config.pollMs === "number" && config.pollMs >= 20 ? Math.min(config.pollMs, 30_000) : 15_000;
  // Projektmodus (REQ-2903 Dead-Man-Signal): älterer Heartbeat ohne Phase-Wechsel ⇒ „wartet ohne Fortschritt“, nie „läuft“.
  const staleAfterS = typeof config.staleAfterS === "number" && config.staleAfterS >= 10 ? config.staleAfterS : 300;
  const hermesDir = typeof config.hermesDir === "string" && config.hermesDir ? config.hermesDir : join(homedir(), ".hermes", "ralph");

  const { sweep, watchFiles, closeRun } = createPolls({ python, factoryBin, staleAfterS, hermesDir });


  return {
    id: "securesight-factory",
    version: "0.1.0",
    capabilities: () => CAPABILITIES,

    /** T26.4 (ADR-0043 §5): factory init über die CLI (Vertrag v1) — der Hub setzt kein Trust und keine Berechtigungen selbst. */
    async onboard(input: { options: Record<string, string>; secret?: string }, signal: AbortSignal): Promise<LoopOnboardResult> {
      const root = (input.options.root ?? "").trim();
      const prd = (input.options.prd ?? "").trim();
      const modus = (input.options.modus ?? "").trim();
      let provider = (input.options.provider ?? "").trim();
      // Modellwahl „provider/model“: ein gültiges Modell bestimmt auch den Provider
      // für factory init (explizite Wahl schlägt das Provider-Feld, im Detail begründet).
      const modellRaw = (input.options.modell ?? "").trim();
      let modellProvider: "anthropic" | "zai" | null = null;
      let modellName = "";
      if (modellRaw) {
        const slash = modellRaw.indexOf("/");
        const candidate = slash > 0 ? (modellRaw.slice(0, slash) as "anthropic" | "zai") : null;
        modellName = slash > 0 ? modellRaw.slice(slash + 1) : "";
        if (candidate !== "anthropic" && candidate !== "zai") return { ok: false, detail: "Modell: „anbieter/modell“ erwartet (anbieter anthropic oder zai)" };
        if (!modellName || !models[candidate].includes(modellName)) return { ok: false, detail: `Modell „${modellName || "?"}“ gehört nicht zur Auswahl von ${candidate}` };
        modellProvider = candidate;
        provider = candidate;
      }
      if (!root.startsWith("/") || root.includes("\0")) return { ok: false, detail: "Projektpfad fehlt oder ist nicht absolut" };
      if (prd && (!prd.startsWith("/") || prd.includes("\0"))) return { ok: false, detail: "PRD-Pfad muss absolut sein (oder leer)" };
      if (modus !== "a" && modus !== "b") return { ok: false, detail: "Betriebsmodus „a“ oder „b“ fehlt" };
      if (provider !== "anthropic" && provider !== "zai") return { ok: false, detail: "Provider „anthropic“ oder „zai“ fehlt" };
      // Projekt-Override der Modell-Routing-Policy: die installierte Standard-Policy
      // kopieren und nur die Modelle patchen — die Factory lädt den Projekt-Override
      // als Ganzes (routing.py mischt nie), deshalb keine Teilüberschreibung.
      const modellOverride = (): { ok: true } | { ok: false; detail: string } => {
        if (!modellProvider || !modellName) return { ok: true };
        const source = factoryPolicySource(factoryBin);
        if (!source) return { ok: false, detail: "Modell gewählt, aber die Standard-Policy der Factory (FACTORY_HOME/policies/modell-routing.json) wurde nicht gefunden" };
        let doc: Record<string, unknown>;
        try {
          doc = JSON.parse(readFileSync(source, "utf8")) as Record<string, unknown>;
        } catch (err) {
          return { ok: false, detail: `Standard-Policy unlesbar: ${err instanceof Error ? err.message : String(err)}` };
        }
        const tiers = doc.tiers as Record<string, { model?: string } | undefined> | undefined;
        if (!tiers || !["planung", "mittel", "einfach"].every((t) => tiers[t])) return { ok: false, detail: "Standard-Policy ohne die Stufen planung/mittel/einfach — Override nicht geschrieben" };
        if (modellProvider === "anthropic") {
          for (const tier of ["planung", "mittel", "einfach"]) tiers[tier]!.model = modellName;
        }
        if (modellProvider === "zai") {
          const providers = (doc.providers ?? {}) as Record<string, Record<string, unknown>>;
          providers.zai = {
            // Standard-Z.ai-Profil der Factory-Policy (api.z.ai, Coding-Plan-Key) — nur
            // gesetzt, wenn die Vorlage selbst keinen Z.ai-Block mitbringt.
            base_url: "https://api.z.ai/api/anthropic",
            key_path: "~/.local/share/opencode/auth.json",
            key_field: "zai-coding-plan.key",
            ...providers.zai,
            tier_models: { planung: modellName, mittel: modellName, einfach: modellName },
          };
          doc.providers = providers;
        }
        doc.default_provider = modellProvider;
        try {
          mkdirSync(join(root, "policies"), { recursive: true });
          writeFileSync(join(root, "policies", "modell-routing.json"), `${JSON.stringify(doc, null, 2)}\n`);
        } catch (err) {
          return { ok: false, detail: `policies/modell-routing.json nicht schreibbar: ${err instanceof Error ? err.message : String(err)}` };
        }
        return { ok: true };
      };
      return await new Promise((resolve) => {
        const factoryStart = spawnArgv(factoryBin, ["init", "--root", root, ...(input.options.reconfigure === "1" ? ["--reconfigure"] : []), "--modus", modus, "--provider", provider, ...(prd ? ["--from-prd", prd] : [])]);
        execFile(factoryStart.file, factoryStart.args, { timeout: 120_000, maxBuffer: 1024 * 1024, signal, ...(factoryStart.shell ? { shell: true } : {}) }, (err, stdout, stderr) => {
          if (signal.aborted) return resolve({ ok: false, detail: "abgebrochen" });
          const exit = err ? (typeof (err as { code?: unknown }).code === "number" ? (err as { code: number }).code : -1) : 0;
          if (exit !== 0) return resolve({ ok: false, detail: (stderr || (err instanceof Error ? err.message : "") || stdout || `Exit ${exit}`).trim().slice(0, 300) });
          let doc: Record<string, unknown> | null = null;
          try {
            const parsed: unknown = JSON.parse(stdout);
            doc = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
          } catch {
            /* Fehlerfall unten */
          }
          if (!doc) return resolve({ ok: false, detail: "factory init: stdout ist kein JSON (Vertrag v1 verletzt)" });
          const override = modellOverride();
          if (!override.ok) return resolve({ ok: false, detail: override.detail });
          const lines = Array.isArray(doc.checkliste) ? doc.checkliste.filter((l): l is string => typeof l === "string") : [];
          const ready = lines.some((l) => l.startsWith("ready:"));
          const modellDetail = modellProvider && modellName ? ` · modell: ${modellName} (${modellProvider}) für alle Stufen — policies/modell-routing.json` : "";
          resolve({ ok: true, ready, options: { anbindung: "bestehend" }, detail: `${lines.join(" · ").slice(0, 400)}${ready ? "" : " · noch nicht bereit"}${modellDetail}` });
        });
      });
    },

    async start(spec: LoopStartSpec, ctx: AdapterContext, io: LoopIo): Promise<SessionHandle> {
      // Schnittstelle v1: repo = scripts/betrieb.py (Factory-Repo selbst), project = .factory/config.json ohne betrieb.py.
      const hasBetrieb = existsSync(under(spec.project, "scripts", "betrieb.py"));
      const hasFactory = existsSync(under(spec.project, ".factory", "config.json"));
      if (!hasBetrieb && !hasFactory) throw new Error(`„${spec.project}“ ist kein securesight-factory-Projekt (weder scripts/betrieb.py noch .factory/config.json vorhanden)`);
      const mode: "repo" | "project" = hasBetrieb ? "repo" : "project";
      const orchestrator = mode === "repo" && spec.orchestrator === "hermes" ? "hermes" : "self";
      const epic = spec.options.epic?.trim() || null;
      if (orchestrator === "hermes" && (!epic || !EPIC_PATTERN.test(epic))) throw new Error("Orchestrator hermes braucht die Option „epic“ (Name des Hermes-Epics)");
      const resumed = io.resume as Partial<Cursor> | null;
      const run: Run = {
        root: spec.project,
        mode,
        orchestrator,
        epic,
        cursor: { offsets: { ...(resumed?.offsets ?? {}) }, notified: [...(resumed?.notified ?? [])] },
        io,
        timers: [],
        closeWatch: null,
        busy: { slow: false, fast: false },
        seeding: resumed === null || resumed === undefined,
        closed: false,
        progressOk: false,
        health: { state: "degraded", detail: "noch nicht gelesen" },
        last: new Map(Object.entries(resumed?.last ?? {})),
      };
      runs.set(ctx.sessionId, run);
      // Erster Durchlauf gleich im start(): der Hub sieht sofort, ob das Projekt lesbar ist.
      await sweep(run, ctx, "slow");
      await sweep(run, ctx, "fast");
      run.seeding = false;
      run.timers = [setInterval(() => void sweep(run, ctx, "slow"), pollMs), setInterval(() => void sweep(run, ctx, "fast"), FAST_MS)];
      for (const t of run.timers) t.unref();
      run.closeWatch = watchFiles(run, ctx);
      ctx.signal.addEventListener("abort", () => closeRun(run), { once: true });
      return { sessionId: ctx.sessionId, meta: { project: spec.project, mode, orchestrator, ...(epic ? { epic } : {}) } };
    },

    async control(_handle: SessionHandle, input: LoopControlInput): Promise<Ack> {
      return { ok: false, detail: `Befehl „${input.kind}“ gibt es nicht: securesight-factory wird nur beobachtet (der Supervisor darf nur lesen und eskalieren)` };
    },

    async status(handle: SessionHandle): Promise<HealthReport> {
      const run = runs.get(handle.sessionId);
      return !run || run.closed ? { state: "down", detail: "getrennt" } : run.health;
    },

    async stop(handle: SessionHandle): Promise<void> {
      const run = runs.get(handle.sessionId);
      if (!run || run.closed) return;
      closeRun(run);
    },
  };
}
