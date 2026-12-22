/**
 * T1.5-8 — prompt enhancer. Design decision (EPIC-P1.5 §3.4), made with
 * real measurements, not a guess:
 *
 *   (a) the currently-selected coding adapter itself, via a quick
 *       throwaway call — CHOSEN.
 *   (b) a separate local model — initially rejected for lack of local
 *       infrastructure; superseded by ADR-0089 (EPIC-P68): local first,
 *       selected adapter as fallback.
 *
 * EPIC-P68 (ADR-0089): the local model (assistant.model) is asked first —
 * no quota, data stays on own hardware. Busy, unreachable, slow or empty →
 * the selected adapter's one-shot; only an adapter without one falls
 * through to opencode. Every skipped stage comes back with its reason.
 *
 * EPIC-P112 T112.31: I/O hinter PromptsIo; Datei ≤400 (Parser/CLI ausgelagert).
 */
import type { RewriteEngine as EngineRef, SkippedEngine } from "@ancientvoid/contracts";
import { type OneShotRunner } from "./enhance-cli.ts";
import {
  ADAPTER_LABEL,
  cliPrompt,
  enhanceFailure,
  enhanceFlavorFor,
  enhanceTask,
  cleanLocalAnswer,
  type EnhanceFlavor,
  type EnhanceResult,
  type Registration,
  type RewriteTask,
} from "./enhance-parse.ts";

export type { SkippedEngine };
export type { EnhanceFlavor, RewriteTask } from "./enhance-parse.ts";
export {
  cleanLocalAnswer,
  enhanceFlavorFor,
  opencodeEnhanceArgs,
  parseClaudeEnhanceOutput,
  parseCodexEnhanceOutput,
  parseDshEnhanceOutput,
  parseOpencodeEnhanceOutput,
} from "./enhance-parse.ts";
export type { OneShotRunner } from "./enhance-cli.ts";

/** The local OpenAI-compatible model (assistant.model, ADR-0027). */
export interface LocalRewriteModel {
  url: string;
  model: string;
  apiKey?: string | undefined;
  /** Netzfunktion — in der Composition gebunden (N26, ADR-0146 Nachtrag). */
  fetch: typeof fetch;
  /** Whole call; default 45s. */
  timeoutMs?: number;
}

const LOCAL_TIMEOUT_MS = 45_000;
const SLOTS_TIMEOUT_MS = 2_000;

/** A stage that was passed over — the reason ends up in `skipped`. */
class SkipStage extends Error {}

/** llama.cpp `GET /slots` (server root, not /v1): every slot processing =
 * busy. A server without the endpoint (404/501) or a slow answer gives no
 * verdict — the real call then runs into its own timeout. */
export async function localModelState(cfg: LocalRewriteModel): Promise<"free" | "busy" | "unknown" | "unreachable"> {
  const base = cfg.url.replace(/\/+$/, "").replace(/\/v1$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SLOTS_TIMEOUT_MS);
  try {
    const res = await cfg.fetch(`${base}/slots`, {
      signal: controller.signal,
      headers: cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {},
    });
    if (res.status === 503) return "busy";
    if (!res.ok) return "unknown";
    const slots = (await res.json()) as unknown;
    if (!Array.isArray(slots) || slots.length === 0) return "unknown";
    return slots.every((slot) => (slot as { is_processing?: unknown }).is_processing === true) ? "busy" : "free";
  } catch {
    return controller.signal.aborted ? "unknown" : "unreachable";
  } finally {
    clearTimeout(timer);
  }
}

export async function localOneShot(cfg: LocalRewriteModel, task: RewriteTask): Promise<string> {
  const state = await localModelState(cfg);
  if (state === "busy") throw new SkipStage("ausgelastet (alle Slots belegt)");
  if (state === "unreachable") throw new SkipStage("nicht erreichbar");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs ?? LOCAL_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await cfg.fetch(`${cfg.url.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.2,
          max_tokens: 1500,
          messages: [
            { role: "system", content: task.context ? `${task.instruction}\n\n${task.context}` : task.instruction },
            { role: "user", content: task.user },
          ],
        }),
      });
    } catch {
      throw new SkipStage(controller.signal.aborted ? "hat nicht rechtzeitig geantwortet" : "nicht erreichbar");
    }
    if (res.status === 503 || res.status === 429) throw new SkipStage(`ausgelastet (HTTP ${res.status})`);
    if (!res.ok) throw new SkipStage(`Fehler HTTP ${res.status}`);
    let body: { choices?: { message?: { content?: string } }[] };
    try {
      body = (await res.json()) as typeof body;
    } catch {
      throw new SkipStage(controller.signal.aborted ? "hat nicht rechtzeitig geantwortet" : "unlesbare Antwort");
    }
    const text = cleanLocalAnswer(body.choices?.[0]?.message?.content ?? "");
    if (!text) throw new SkipStage("leere Antwort");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export interface RewriteOptions {
  /** Absent = no local model configured; the stage is skipped with that reason. */
  local?: LocalRewriteModel;
  registration?: Registration;
  preferred?: { id: string; registration?: Registration; model?: string };
  /** Spawnt die CLIs — production: `createCliOneShot(io, env)`; Tests injizieren einen Doppelgänger. */
  runOneShot: OneShotRunner;
}

export interface RewriteResult {
  text: string;
  engine: EngineRef;
  skipped: SkippedEngine[];
  costUsd?: number;
  latencyMs: number;
}

/** Thrown when every stage failed; carries what each one said. */
export class RewriteFailed extends Error {
  readonly skipped: SkippedEngine[];
  constructor(message: string, skipped: SkippedEngine[]) {
    super(message);
    this.skipped = skipped;
  }
}

function skipLine(skipped: SkippedEngine[]): string {
  return skipped.map((s) => `${s.engine}: ${s.reason}`).join(" · ");
}

/**
 * EPIC-P68 engine chain: local model → the selected adapter's one-shot →
 * opencode (only when the adapter has none). `project` is the cwd for the
 * CLIs — the caller has already checked it against projectRoots.
 */
export async function rewriteWithChain(adapterId: string, task: RewriteTask, project: string, options: RewriteOptions): Promise<RewriteResult> {
  const start = Date.now();
  const skipped: SkippedEngine[] = [];
  const run = options.runOneShot;
  const attempt = async (flavor: EnhanceFlavor, id: string, registration?: Registration, model?: string): Promise<RewriteResult> => {
    const out = await run(flavor, cliPrompt(task), project, registration, model);
    if (!out.enhanced) throw new Error(`${ADAPTER_LABEL[flavor]} hat keinen Text geliefert.`);
    return {
      text: out.enhanced,
      engine: { kind: "adapter", id, ...(model && { model }) },
      skipped,
      ...(out.costUsd !== undefined ? { costUsd: out.costUsd } : {}),
      latencyMs: Date.now() - start,
    };
  };
  const preferred = options.preferred;
  const preferredFlavor = preferred?.registration && enhanceFlavorFor(preferred.id, preferred.registration.module, preferred.registration.config);
  if (preferred) {
    try {
      if (!preferredFlavor) throw new Error("Gewählte Engine nicht verfügbar");
      return await attempt(preferredFlavor, preferred.id, preferred.registration, preferred.model);
    } catch (err) {
      skipped.push({ engine: preferred.id, reason: err instanceof Error ? err.message : String(err) });
    }
  }
  const local = options.local;
  if (!local) {
    skipped.push({ engine: "Lokales Modell", reason: "nicht konfiguriert" });
  } else {
    try {
      const text = await localOneShot(local, task);
      return { text, engine: { kind: "local", id: "local", model: local.model }, skipped, latencyMs: Date.now() - start };
    } catch (err) {
      skipped.push({ engine: `Lokales Modell (${local.model})`, reason: err instanceof Error ? err.message : String(err) });
    }
  }

  const native = enhanceFlavorFor(adapterId, options.registration?.module, options.registration?.config);
  if (!native) skipped.push({ engine: adapterId, reason: "kein eigener One-Shot" });
  const useNative = native !== null && (preferred?.id !== adapterId || preferred.model !== undefined);
  const flavor = useNative ? native : "opencode";
  if (!useNative && preferredFlavor === "opencode") {
    throw new RewriteFailed(`Prompt verbessern fehlgeschlagen — ${skipLine(skipped)}`, skipped);
  }
  try {
    const model = flavor === "pi" && typeof options.registration?.config?.model === "string" ? options.registration.config.model : undefined;
    return await attempt(flavor, useNative ? adapterId : "opencode", useNative ? options.registration : undefined, model);
  } catch (err) {
    const failure = enhanceFailure(ADAPTER_LABEL[flavor], err);
    skipped.push({ engine: ADAPTER_LABEL[flavor], reason: failure.message });
    throw new RewriteFailed(`Prompt verbessern fehlgeschlagen — ${skipLine(skipped)}`, skipped);
  }
}

export async function enhancePrompt(
  adapterId: string,
  rawText: string,
  project: string,
  options: RewriteOptions & { context?: string },
): Promise<EnhanceResult> {
  const result = await rewriteWithChain(adapterId, enhanceTask(rawText, options.context), project, options);
  return {
    enhanced: result.text,
    engine: result.engine,
    skipped: result.skipped,
    ...(result.costUsd !== undefined ? { costUsd: result.costUsd } : {}),
    latencyMs: result.latencyMs,
  };
}
