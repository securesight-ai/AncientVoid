import { readFileSync } from "node:fs";
import { EmittedEvent, TOOL_GATES, type Adapter, type AdapterContext, type SessionSpec } from "@ancientvoid/contracts";

/**
 * Adapter test kit — the hub's contract, executable.
 *
 * Contributors run `runContractTests(createAdapter)` against their adapter and
 * get the identical checks the hub applies at runtime. If these pass, the
 * adapter integrates (the whole point of the contract).
 */

export { makeRecordingContext, waitFor, type ContractTestResult, type RecordingContext } from "./helpers.ts";
import { makeRecordingContext, waitFor, type ContractTestResult } from "./helpers.ts";

export interface ContractTestOptions {
  /** Time to wait for first events after start. */
  firstEventTimeoutMs?: number;
  /** Adapter config for the factory. */
  config?: Record<string, unknown>;
  /** Skip recover test (adapters without recover()). */
  skipRecover?: boolean;
  /** BUG-0004: adapters that call ctx.spawnWorker need a mock. The default
   * still throws so a missing override stays loud. */
  spawnWorker?: AdapterContext["spawnWorker"];
}

/**
 * Run the full contract suite against an adapter factory.
 * Returns per-check results — all green = hub-integrable.
 */
export async function runContractTests(
  factory: (config?: Record<string, unknown>) => Adapter,
  opts: ContractTestOptions = {},
): Promise<ContractTestResult[]> {
  const results: ContractTestResult[] = [];
  const check = (name: string, fn: () => void | Promise<void>) =>
    (async () => {
      try {
        await fn();
        results.push({ name, ok: true });
      } catch (err) {
        results.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
      }
    })();

  const adapter = factory(opts.config);

  await check("identity: id + semver version", () => {
    if (!adapter.id || typeof adapter.id !== "string") throw new Error("missing id");
    if (!/^\d+\.\d+\.\d+/.test(adapter.version)) throw new Error("version must be semver");
  });

  await check("capabilities(): complete shape", () => {
    const caps = adapter.capabilities();
    for (const key of ["reasoning", "tools", "cost", "steer"] as const) {
      if (typeof caps[key] !== "boolean") throw new Error(`capabilities.${key} must be boolean`);
    }
    if (caps.nativeDiscovery !== "read-only" && caps.nativeDiscovery !== "none") {
      throw new Error("capabilities.nativeDiscovery must be read-only or none");
    }
    if (caps.nativeResume !== "native" && caps.nativeResume !== "none") {
      throw new Error("capabilities.nativeResume must be native or none");
    }
    // ADR-0036: a declared resume must carry a usable template — the live
    // hand-run BEHIND a declaration stays an MR-description duty (AC-P17-2),
    // the kit checks only that what is declared has the agreed shape.
    if (caps.resume !== undefined) {
      if (!Array.isArray(caps.resume.argv) || caps.resume.argv.length === 0 || caps.resume.argv.some((a) => typeof a !== "string" || a.length === 0)) {
        throw new Error("capabilities.resume.argv must be a non-empty string array");
      }
      if (!caps.resume.argv.some((a) => a.includes("{sessionId}") || a.includes("{token}"))) {
        throw new Error("capabilities.resume.argv must contain a {sessionId} or {token} placeholder");
      }
      if (caps.resume.ref !== "native" && caps.resume.ref !== "token") {
        throw new Error("capabilities.resume.ref must be native or token");
      }
      if (caps.resume.auto && !caps.resume.hub) throw new Error("resume.auto requires resume.hub");
      if (caps.resume.hub && caps.resume.ref !== "native") throw new Error("resume.hub requires a native ref");
    }
    // ADR-0042: declared slash commands must be well-formed — the kit checks
    // the shape, the evidence level (documented/live) stays a declaration
    // duty documented in docs/adapters.md (same split as `resume`).
    if (caps.commands !== undefined) {
      const seen = new Set<string>();
      for (const c of caps.commands) {
        if (!/^\/[a-z0-9][a-z0-9-]*$/.test(c.name)) throw new Error(`capabilities.commands: "${c.name}" must be a slash name like /compact (lowercase [a-z0-9-])`);
        if (seen.has(c.name)) throw new Error(`capabilities.commands: duplicate "${c.name}"`);
        seen.add(c.name);
        if (typeof c.description !== "string" || !c.description.trim()) throw new Error(`capabilities.commands: "${c.name}" needs a description`);
        if (c.scope !== "start" && c.scope !== "steer" && c.scope !== "both") throw new Error(`capabilities.commands: "${c.name}" scope must be start|steer|both`);
      }
    }
    // ADR-0018: the per-function matrix, and no promise the tools can't keep.
    const f = caps.features;
    if (!f) throw new Error("capabilities.features missing (ADR-0018)");
    for (const key of ["followUp", "interrupt", "questions", "skills", "agents", "images", "files", "contextFork"] as const) {
      if (typeof f[key] !== "boolean") throw new Error(`capabilities.features.${key} must be boolean`);
    }
    if (!TOOL_GATES.includes(f.toolGate)) throw new Error(`capabilities.features.toolGate must be one of ${TOOL_GATES.join(", ")}`);
    if (f.modelChoice !== "start" && f.modelChoice !== "none") throw new Error("capabilities.features.modelChoice must be start or none");
    // ADR-0155: optional — absent or "none" is off, "restart" is the only promise; the contract has no third value.
    if (f.turnModel !== undefined && f.turnModel !== "none" && f.turnModel !== "restart") throw new Error("capabilities.features.turnModel must be none or restart");
    // ADR-0155 §3 (T117.10): optional — absent is off; a boolean, never a promise in words.
    if (f.isolatedReview !== undefined && typeof f.isolatedReview !== "boolean") throw new Error("capabilities.features.isolatedReview must be boolean or absent");
    if (caps.steer !== (f.followUp || f.interrupt)) throw new Error("capabilities.steer must equal features.followUp || features.interrupt");
    if (!caps.tools && f.toolGate !== "none") throw new Error("an adapter without tools has toolGate none");
    // ADR-0140: the unattended form of a turn — a loop passes it as one line, so no whitespace
    // inside a part; `{prompt}` exactly once, `{model}` the same way when the harness takes a model.
    if (caps.headless) {
      for (const [name, parts, mark] of [["argv", caps.headless.argv, "{prompt}"], ["model", caps.headless.model, "{model}"]] as const) {
        if (parts === undefined) continue;
        if (!Array.isArray(parts) || parts.length === 0 || parts.some((p) => typeof p !== "string" || /\s/.test(p))) throw new Error(`capabilities.headless.${name}: string parts without whitespace`);
        if (parts.filter((p) => p === mark).length !== 1) throw new Error(`capabilities.headless.${name} needs "${mark}" exactly once`);
      }
      if (typeof caps.headless.argv[0] !== "string" || !caps.headless.argv[0]) throw new Error("capabilities.headless.argv: the CLI comes first");
      // A model at start (ADR-0018) needs the model part of the unattended form — a loop passes it nowhere else.
      if ((f.modelChoice === "start") !== (caps.headless.model !== undefined)) throw new Error("capabilities.headless.model: exactly when features.modelChoice is start");
    }
  });

  const ctx = makeRecordingContext(opts.spawnWorker ? { spawnWorker: opts.spawnWorker } : {});
  const spec: SessionSpec = {
    adapter: adapter.id,
    project: process.cwd(),
  };
  let handle = null as Awaited<ReturnType<Adapter["start"]>> | null;

  await check("start(): resolves to handle", async () => {
    handle = await adapter.start(spec, ctx);
    if (!handle || typeof handle.sessionId !== "string") throw new Error("no handle.sessionId");
  });

  await check("emits schema-valid events", async () => {
    await waitFor(() => ctx.events.length > 0, opts.firstEventTimeoutMs ?? 3000);
    for (const ev of ctx.events) {
      const parsed = EmittedEvent.safeParse(ev);
      if (!parsed.success) {
        throw new Error(`invalid event: ${parsed.error.issues[0]?.message}`);
      }
      if (ev.summary.length > 200) throw new Error("summary > 200 chars");
    }
  });

  await check("status(): health report", async () => {
    if (!handle) throw new Error("no handle");
    const rep = await adapter.status(handle);
    if (!["healthy", "degraded", "down", "broken"].includes(rep.state)) {
      throw new Error(`invalid health state: ${rep.state}`);
    }
  });

  await check("stop(): clean shutdown", async () => {
    if (!handle) throw new Error("no handle");
    await adapter.stop(handle, ctx);
    const rep = await adapter.status(handle);
    if (rep.state === "healthy") throw new Error("still healthy after stop");
  });

  if (!opts.skipRecover) {
    await check("recover(): optional but callable", async () => {
      if (!adapter.recover) return; // optional — absence is fine
      const recCtx = makeRecordingContext({ sessionId: "recovered-session" });
      const h = await adapter.recover("recovered-session", 0, recCtx);
      if (h === undefined) throw new Error("recover must return handle or null, not undefined");
      if (h) await adapter.stop(h, recCtx).catch(() => undefined);
    });
  }

  return results;
}

/** Assert helper: throws when any result failed. */
export function assertContractGreen(results: ContractTestResult[]): void {
  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    throw new Error(
      `contract tests failed:\n${failed.map((f) => `  ✗ ${f.name}: ${f.detail}`).join("\n")}`,
    );
  }
}

/**
 * T1.4 fixture system — the generic half of the "load a captured
 * stream-json fixture, normalize every line, check the result" pattern
 * adapter-claude and adapter-codex each wrote by hand for T1.2/T1.3. The
 * provider-specific mapping logic stays in each adapter's own
 * normalize.ts (T1.1's conclusion: that part has no real second caller);
 * loading a fixture file and validating what came out of it against the
 * NormalizedEvent contract does, so it lives here.
 *
 * Record fixtures with `scripts/capture-adapter-fixture.mjs` (anonymizes
 * + secret-scans before writing) — AGENTS.md: "Fixtures für echte
 * CLI-Streams (P1): aufgezeichnet, anonymisiert, secret-gescannt — nie
 * Roh-Logs committen."
 */

/** Reads a `.jsonl` fixture (one JSON value per non-blank line). */
export function loadFixtureLines(path: string): unknown[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .map((l) => JSON.parse(l));
}

/**
 * Asserts every event is schema-valid against the NormalizedEvent contract
 * (the same check runContractTests() runs on a live adapter's output —
 * the schema itself enforces the summary length cap, so this doesn't
 * duplicate that check). Throws with the offending event on the first
 * failure.
 */
export function assertFixtureEventsValid(events: readonly EmittedEvent[]): void {
  for (const ev of events) {
    const parsed = EmittedEvent.safeParse(ev);
    if (!parsed.success) {
      throw new Error(
        `invalid event from fixture: ${parsed.error.issues[0]?.message} — ${JSON.stringify(ev).slice(0, 300)}`,
      );
    }
  }
}

/**
 * Loads a fixture and runs it through an adapter's normalize function,
 * asserting every resulting event is schema-valid. Returns the events so
 * callers can layer their own provider-specific assertions on top.
 */
export function checkFixture(path: string, normalize: (line: unknown) => EmittedEvent[]): EmittedEvent[] {
  // Not `.flatMap(normalize)`: Array.flatMap's callback signature is
  // (item, index, array) — passing normalize directly hands a normalizer
  // with an optional second parameter (e.g. adapter-codex's `model`) the
  // line's numeric array index instead, silently. Wrapping in an arrow
  // forwards exactly one argument, matching this function's own signature.
  const events = loadFixtureLines(path).flatMap((line) => normalize(line));
  assertFixtureEventsValid(events);
  return events;
}

export { runLoopContractTests, type LoopContractOptions } from "./loop.ts";
export { createLoopConnector as createFakeLoopConnector } from "./fake-loop.ts";
