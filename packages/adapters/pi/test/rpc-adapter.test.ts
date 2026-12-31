import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import type { WorkerProcess } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { fileURLToPath } from "node:url";

/**
 * Lenken mitten im Zug, ohne Zweitprozess (BUG-0261). Der nachgebaute
 * pi-Prozess spricht das echte RPC-Protokoll (`pi --mode rpc`, docs/rpc.md):
 * Antworten mit Id, Ereignisse ohne Id, Befehle beantwortet pi auch zwischen
 * Zügen. Der pi-Eigentest am 2026-11-23 lieferte genau diese Sätze: `prompt` →
 * `disposition: "started"`, dann `queue_update` mitten im `tool_execution_update`,
 * `steer` → `disposition: "queued"`.
 */
type Fake = WorkerProcess & {
  zustand: Record<string, unknown>;
  /** Stufen, die dieser nachgebaute pi-Prozess für sein Modell nennt (pi: `get_available_thinking_levels`). */
  stufen?: string[];
  contextUsage?: { tokens: number | null; contextWindow: number };
  compactError?: string;
  ereignis: (o: Record<string, unknown>) => void;
  gesendet: Record<string, unknown>[];
};

// pis Einstellungen dieses Rechners dürfen die Tests nicht bestimmen.
const AGENT_DIR = mkdtempSync(join(tmpdir(), "av-pi-agent-"));
process.env.PI_CODING_AGENT_DIR = AGENT_DIR;

const BEANTWORDET = new Set(["set_model", "set_thinking_level", "get_available_thinking_levels", "get_state", "get_session_stats", "abort", "compact", "prompt", "steer"]);

function piProzess(): Fake {
  let stdout: ((chunk: string) => void) | undefined;
  const exit = new Set<(code: number | null) => void>();
  const gesendet: Record<string, unknown>[] = [];
  const fake: Fake = {
    zustand: { isStreaming: false, sessionId: "pi-uuid-1", sessionFile: "/p/pi-uuid-1.jsonl" },
    onStdout: (cb) => {
      stdout = cb;
    },
    onStderr: () => undefined,
    onExit: (cb) => exit.add(cb),
    write: (data) => {
      const befehl = JSON.parse(data) as Record<string, unknown>;
      gesendet.push(befehl);
      const id = typeof befehl.id === "string" ? befehl.id : undefined;
      const typ = String(befehl.type ?? "");
      if (!id || !BEANTWORDET.has(typ)) return;
      // pi antwortet auf jeden Befehl — asynchron, in beliebiger Reihenfolge.
      queueMicrotask(() => {
        const data = typ === "get_state" ? fake.zustand
          : typ === "get_session_stats" ? { contextUsage: fake.contextUsage }
          : typ === "get_available_thinking_levels" ? { levels: fake.stufen ?? ["off", "minimal", "low", "medium", "high"] }
          : typ === "prompt" || typ === "steer"
            ? { disposition: typ === "steer" ? "queued" : fake.zustand.isStreaming === true ? "queued" : "started" }
            : undefined;
        const error = typ === "compact" ? fake.compactError : undefined;
        if (typ === "compact" && !error && fake.contextUsage) fake.contextUsage.tokens = null;
        stdout?.(`${JSON.stringify({ id, type: "response", command: typ, success: !error, data, error })}\n`);
      });
    },
    kill: async () => {
      for (const cb of exit) cb(143);
    },
    exited: () => new Promise(() => undefined),
    ereignis: (o) => stdout?.(`${JSON.stringify(o)}\n`),
    gesendet,
  };
  return fake;
}

function sitzung(mode: "rpc" | "oneshot", opts?: { askUser?: boolean; planTool?: boolean; model?: string; befehl?: string; laeuft?: boolean; autoCompactAtPercent?: number | false | undefined; nativeAuto?: boolean | undefined }) {
  const prozesse: Fake[] = [];
  const gestartet: string[][] = [];
  const ctx = makeRecordingContext({
    spawnWorker: async (cmd) => {
      gestartet.push(cmd);
      const p = piProzess();
      if (opts?.laeuft !== undefined) p.zustand.isStreaming = opts.laeuft;
      p.zustand.autoCompactionEnabled = opts?.nativeAuto ?? true;
      prozesse.push(p);
      return p;
    },
  });
  const adapter = createAdapter({ mode, ...(opts?.askUser === undefined ? {} : { askUser: opts.askUser }), ...(opts?.planTool === undefined ? {} : { planTool: opts.planTool }), model: opts?.model, autoCompactAtPercent: opts?.autoCompactAtPercent, command: opts?.befehl ?? "pi" });
  return { adapter, ctx, prozesse, gestartet };
}

describe("pi im RPC-Modus — ein Prozess, Lenken mitten im Zug", () => {
  it("startet den Steuerprozess und schickt den Prompt auf stdin, nicht ins Argv", async () => {
    const { adapter, ctx, prozesse, gestartet } = sitzung("rpc", { model: "strata/qwen" });
    await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "baue das" }, ctx);
    expect(gestartet[0]!.slice(0, 3)).toEqual(["pi", "--mode", "rpc"]);
    expect(gestartet[0]!.join(" ")).toContain("--model strata/qwen");
    expect(gestartet[0]!.join(" ")).not.toContain("baue das");
    const p = prozesse[0]!;
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "pi.session"));
    expect(p.gesendet).toContainEqual({ type: "prompt", message: "baue das" });
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "pi.session")?.payload).toMatchObject({
      nativeSessionId: "pi-uuid-1",
      sessionFile: "/p/pi-uuid-1.jsonl",
    });
  });

  it.each(["rpc", "oneshot"] as const)("%s: gibt pi das Plan-Werkzeug mit — abschaltbar (ADR-0174)", async (mode) => {
    const an = sitzung(mode);
    await an.adapter.start({ adapter: "pi", project: process.cwd(), prompt: "x" }, an.ctx);
    const extension = /-e (\S+todowrite\.ts)/.exec(an.gestartet[0]!.join(" "))?.[1];
    expect(extension && existsSync(extension)).toBe(true);
    const aus = sitzung(mode, { planTool: false });
    await aus.adapter.start({ adapter: "pi", project: process.cwd(), prompt: "x" }, aus.ctx);
    expect(aus.gestartet[0]!.join(" ")).not.toContain("todowrite");
  });

  it.each(["rpc", "oneshot"] as const)("%s: sagt pi, dass Rückfragen erwünscht sind — abschaltbar", async (mode) => {
    const an = sitzung(mode);
    await an.adapter.start({ adapter: "pi", project: process.cwd(), prompt: "baue das" }, an.ctx);
    expect(an.gestartet[0]!.join(" ")).toContain("--append-system-prompt");
    expect(an.gestartet[0]!.join(" ")).toContain("Do not guess to avoid asking");
    const aus = sitzung(mode, { askUser: false });
    await aus.adapter.start({ adapter: "pi", project: process.cwd(), prompt: "baue das" }, aus.ctx);
    expect(aus.gestartet[0]!.join(" ")).not.toContain("--append-system-prompt");
  });

  it("liefert die Ereignisse des Steuerprozesses als ganz normale Hub-Ereignisse", async () => {
    const { adapter, ctx, prozesse } = sitzung("rpc");
    await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "lies das" }, ctx);
    const p = prozesse[0]!;
    p.ereignis({ type: "agent_start" });
    p.ereignis({ type: "message_update", assistantMessageEvent: { type: "text_end", content: "fertig gelesen" } });
    p.ereignis({ type: "tool_execution_end", toolCallId: "call_1", isError: false, result: { content: [{ type: "text", text: "Read image file [image/png]" }] } });
    p.ereignis({ type: "queue_update", steering: ["anders machen"] });
    p.ereignis({ type: "agent_settled" });
    await waitFor(() => ctx.events.some((e) => e.type === "tool_result"));
    expect(ctx.events.some((e) => e.type === "assistant" && (e.payload as { text?: string }).text === "fertig gelesen")).toBe(true);
    expect(ctx.events.find((e) => e.type === "tool_result")?.payload).toMatchObject({ toolUseId: "call_1" });
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "pi.queue")?.summary).toContain("vorgemerkt — 1 Lenkung");
  });

  it("Lenkung im laufenden Zug geht als `steer` an denselben Prozess", async () => {
    const { adapter, ctx, prozesse, gestartet } = sitzung("rpc", { laeuft: true });
    const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "start" }, ctx);
    const p = prozesse[0]!;
    p.ereignis({ type: "agent_start" });
    const ack = await adapter.steer(handle, { kind: "prompt", text: "Abbruch, stattdessen X" }, ctx);
    expect(ack.ok).toBe(true);
    expect(p.gesendet).toContainEqual({ type: "steer", message: "Abbruch, stattdessen X" });
    expect(p.gesendet.filter((r) => r.type === "prompt")).toHaveLength(1);
    expect(gestartet).toHaveLength(1); // kein Zweitprozess auf dieselbe native Session
  });

  it("Meldung nach Zugende ist ein normaler Prompt im selben Prozess", async () => {
    const { adapter, ctx, prozesse, gestartet } = sitzung("rpc");
    const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "start" }, ctx);
    const p = prozesse[0]!;
    p.ereignis({ type: "agent_start" });
    p.contextUsage = { tokens: 100, contextWindow: 10_000 };
    p.ereignis({ type: "agent_settled" });
    await waitFor(() => ctx.events.some((e) => e.payload.kind === "pi.context"));
    await adapter.steer(handle, { kind: "prompt", text: "noch was" }, ctx);
    expect(p.gesendet).toContainEqual({ type: "prompt", message: "noch was" });
    expect(p.gesendet.some((r) => r.type === "steer")).toBe(false);
    expect(gestartet).toHaveLength(1);
  });

  it("/compact braucht keinen Zweitprozess mehr", async () => {
    const { adapter, ctx, prozesse, gestartet } = sitzung("rpc");
    const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "start" }, ctx);
    const ack = await adapter.steer(handle, { kind: "prompt", text: "/compact" }, ctx);
    expect(ack.ok).toBe(true);
    expect(prozesse[0]!.gesendet.some((r) => r.type === "compact")).toBe(true);
    expect(gestartet).toHaveLength(1);
  });

  it.each([
    { fill: 699_999, expected: false },
    { fill: 700_000, expected: true },
    { fill: 550_000, target: 55, expected: true },
    { fill: 900_000, target: false as const, expected: false },
    { fill: 900_000, nativeAuto: false, expected: true },
    { fill: null, expected: false },
  ])("verdichtet am Zugende bei gemessenen $fill Tokens (erwartet: $expected)", async ({ fill, target, nativeAuto, expected }) => {
    const { adapter, ctx, prozesse } = sitzung("rpc", { autoCompactAtPercent: target, nativeAuto });
    const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "start" }, ctx);
    const p = prozesse[0]!;
    p.contextUsage = { tokens: fill, contextWindow: 1_000_000 };
    p.ereignis({ type: "agent_start" });
    p.ereignis({ type: "agent_settled" });
    await waitFor(() => ctx.events.some((e) => e.payload.kind === "pi.context"));
    if (expected) await waitFor(() => ctx.events.some((e) => e.payload.kind === "pi.early_compaction" && e.payload.success === true));
    expect(p.gesendet.filter((r) => r.type === "compact")).toHaveLength(expected ? 1 : 0);
    expect(prozesse).toHaveLength(1);
    const measurement = ctx.events.filter((e) => e.payload.kind === "pi.context").at(-1);
    expect(measurement?.payload).toMatchObject({ contextInputTokens: expected ? null : fill, contextWindowTokens: 1_000_000 });
    if (expected) {
      await adapter.steer(handle, { kind: "prompt", text: "weiter" }, ctx);
      expect(p.gesendet.at(-1)).toMatchObject({ type: "prompt", message: "weiter" });
    }
  });

  it("meldet abgelehnte Compaction und erlaubt den nächsten Prompt", async () => {
    const { adapter, ctx, prozesse } = sitzung("rpc");
    const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "start" }, ctx);
    const p = prozesse[0]!;
    p.contextUsage = { tokens: 800_000, contextWindow: 1_000_000 };
    p.compactError = "not enough older history";
    p.ereignis({ type: "agent_settled" });
    await waitFor(() => ctx.events.some((e) => e.payload.kind === "pi.early_compaction" && e.payload.success === false));
    expect(p.gesendet.filter((r) => r.type === "compact")).toHaveLength(1);
    expect((await adapter.steer(handle, { kind: "prompt", text: "weiter" }, ctx)).ok).toBe(true);
  });

  it("stop bricht über pi selbst ab (`abort`), nicht nur mit Signal", async () => {
    const { adapter, ctx, prozesse } = sitzung("rpc");
    const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "start" }, ctx);
    await adapter.stop(handle, ctx);
    expect(prozesse[0]!.gesendet.some((r) => r.type === "abort")).toBe(true);
  });

  it("meldet Zugrahmen an den Hub — ein persistenter Prozess endet nicht pro Zug", async () => {
    const { adapter, ctx, prozesse } = sitzung("rpc");
    const wendungen: string[] = [];
    (ctx as unknown as { turn: (zustand: string) => void }).turn = (zustand) => wendungen.push(zustand);
    await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "start" }, ctx);
    const p = prozesse[0]!;
    p.ereignis({ type: "agent_start" });
    p.ereignis({ type: "agent_settled" });
    await waitFor(() => wendungen.includes("idle"));
    expect(wendungen).toEqual(["working", "idle"]);
  });

  it("übernimmt nach einem Hub-Neustart denselben Steuerprozess", async () => {
    // Der Adapter darf nach einem Neustart nicht blind einen zweiten pi-Prozess
    // starten und schon gar nicht das One-Shot-Protokoll an einen RPC-Prozess
    // anhängen — sonst ist Lenken genau dann weg, wenn der Hub neu gestartet ist.
    const ordner = mkdtempSync(join(tmpdir(), "av-pi-sessions-"));
    mkdirSync(join(ordner, "projekt"));
    writeFileSync(join(ordner, "projekt", "p_11111111-2222-3333-4444-555555555555.jsonl"), "{}\n");
    const prozess = piProzess();
    prozess.zustand.isStreaming = true;
    const adapter = createAdapter({ mode: "rpc", sessionsDir: ordner });
    const neu = makeRecordingContext({
      adoptWorker: async () => prozess,
      spawnWorker: async () => {
        throw new Error("nach dem Neustart darf kein zweiter pi-Prozess starten");
      },
    });
    Object.defineProperty(neu, "nativeSessionId", { value: "11111111-2222-3333-4444-555555555555" });
    const handle = await adapter.recover!("sitzung-nach-neustart", 0, neu);
    expect(handle).not.toBeNull();
    const ack = await adapter.steer(handle!, { kind: "prompt", text: "lenke nach dem Neustart" }, neu);
    expect(ack.ok).toBe(true);
    expect(prozess.gesendet.some((rahme) => rahme.type === "steer")).toBe(true);
    expect(prozess.gesendet.some((rahme) => rahme.type === "prompt")).toBe(false);
  });

  it("nach einem Hub-Neustart gilt die gewählte Denkstufe weiter, auch wenn der pi-Prozess nicht überlebt hat (sim/P0082)", async () => {
    const ordner = mkdtempSync(join(tmpdir(), "av-pi-sessions-"));
    mkdirSync(join(ordner, "projekt"));
    writeFileSync(join(ordner, "projekt", "p_11111111-2222-3333-4444-555555555555.jsonl"), "{}\n");
    const gestartet: string[][] = [];
    const adapter = createAdapter({ mode: "rpc", sessionsDir: ordner });
    const neu = makeRecordingContext({
      adoptWorker: async () => null,
      spawnWorker: async (cmd) => {
        gestartet.push(cmd);
        return piProzess();
      },
    });
    Object.defineProperty(neu, "nativeSessionId", { value: "11111111-2222-3333-4444-555555555555" });
    Object.defineProperty(neu, "effort", { value: "low" });
    const handle = await adapter.recover!("stufe-nach-neustart", 0, neu);
    await adapter.steer(handle!, { kind: "prompt", text: "weiter" }, neu);
    expect(gestartet[0]!.join(" ")).toContain("--thinking low");
  });

  it("Fähigkeiten: RPC verspricht Lenken mitten im Zug, One-Shot nicht", () => {
    const rpc = createAdapter({ mode: "rpc" }).capabilities();
    expect(rpc.midTurnInput).toBe(true);
    expect(rpc.promptDelivery).toBe("live");
    const einzug = createAdapter({}).capabilities();
    expect(einzug.midTurnInput).toBe(false);
    expect(einzug.promptDelivery).toBe("next-turn");
  });
});

it("Modellwechsel erreicht den laufenden RPC-Prozess zwischen Zügen", async () => {
  const { adapter, ctx, prozesse } = sitzung("rpc");
  const handle = await adapter.start({ adapter: "pi", project: "/tmp", prompt: "go" }, ctx);
  const change = { kind: "configure", model: "av-evo/gemma-4-12b" } as const;
  expect((await adapter.steer(handle, change, ctx)).ok).toBe(false);
  prozesse[0]!.ereignis({ type: "agent_settled" });
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect((await adapter.steer(handle, change, ctx)).ok).toBe(true);
  expect(prozesse[0]!.gesendet).toContainEqual(expect.objectContaining({ type: "set_model", provider: "av-evo", modelId: "gemma-4-12b" }));
});

it("Denkaufwand: die gewählte Stufe erreicht den laufenden pi-Prozess", async () => {
  const { adapter, ctx, prozesse } = sitzung("rpc");
  const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "go" }, ctx);
  prozesse[0]!.ereignis({ type: "agent_settled" });
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect((await adapter.steer(handle, { kind: "configure", effort: "high" }, ctx)).ok).toBe(true);
  expect(prozesse[0]!.gesendet).toContainEqual({ type: "get_available_thinking_levels", id: expect.any(String) });
  expect(prozesse[0]!.gesendet).toContainEqual(expect.objectContaining({ type: "set_thinking_level", level: "high" }));
});

it("Denkaufwand: was pi nicht nennt, lehnt der Adapter mit den genannten Stufen ab", async () => {
  const { adapter, ctx, prozesse } = sitzung("rpc");
  const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "go" }, ctx);
  prozesse[0]!.stufen = ["off", "low"];
  prozesse[0]!.ereignis({ type: "agent_settled" });
  await new Promise<void>((resolve) => setImmediate(resolve));
  const ergebnis = await adapter.steer(handle, { kind: "configure", effort: "max" }, ctx);
  expect(ergebnis.ok).toBe(false);
  expect(ergebnis.detail).toContain("off, low");
  expect(prozesse[0]!.gesendet.some((b) => b.type === "set_thinking_level")).toBe(false);
});

it("Denkaufwand: ohne laufenden Prozess gilt die Stufe beim nächsten Start (--thinking)", async () => {
  const { adapter, ctx, gestartet } = sitzung("rpc");
  const handle = await adapter.start({ adapter: "pi", project: process.cwd() }, ctx);
  expect((await adapter.steer(handle, { kind: "configure", effort: "low" }, ctx)).ok).toBe(true);
  await adapter.steer(handle, { kind: "prompt", text: "go" }, ctx);
  expect(gestartet[0]!.join(" ")).toContain("--thinking low");
});

it("Denkaufwand: die Stufe aus dem Start erreicht pi — auch wenn der Hub ein gescheitertes Gespräch neu startet (sim/P0082)", async () => {
  const { adapter, ctx, gestartet } = sitzung("rpc");
  const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "go", args: { effort: "off" } }, ctx);
  expect(gestartet[0]!.join(" ")).toContain("--thinking off");
  await adapter.stop(handle, ctx);
  await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "weiter", args: { effort: "high" } }, ctx);
  expect(gestartet[1]!.join(" ")).toContain("--thinking high");
  // Zurück auf Standard: pi läse sonst die alte Stufe aus seiner Sitzungsdatei. Es gilt pis eigene Vorgabe, hier sein Hausstandard.
  await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "weiter", args: {} }, ctx);
  expect(gestartet[2]!.join(" ")).toContain("--thinking medium");
});

it("Denkaufwand: „Standard“ ist pis eigene Vorgabe aus settings.json, im laufenden Gespräch wie nach einem Neustart", async () => {
  writeFileSync(join(AGENT_DIR, "settings.json"), JSON.stringify({ defaultThinkingLevel: "xhigh" }));
  try {
    const { adapter, ctx, prozesse, gestartet } = sitzung("rpc");
    const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "go", args: { effort: "low" } }, ctx);
    prozesse[0]!.stufen = ["off", "low", "medium", "xhigh"];
    prozesse[0]!.ereignis({ type: "agent_settled" });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect((await adapter.steer(handle, { kind: "configure", effort: null }, ctx)).ok).toBe(true);
    expect(prozesse[0]!.gesendet).toContainEqual(expect.objectContaining({ type: "set_thinking_level", level: "xhigh" }));
    await adapter.stop(handle, ctx);
    await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "weiter", args: {} }, ctx);
    expect(gestartet[1]!.join(" ")).toContain("--thinking xhigh");
  } finally {
    writeFileSync(join(AGENT_DIR, "settings.json"), "{}");
  }
});

it("Denkaufwand: ohne Wahl bestimmt pi selbst, der Hub gibt nichts vor", async () => {
  const { adapter, ctx, gestartet } = sitzung("rpc");
  await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "go" }, ctx);
  expect(gestartet[0]!.join(" ")).not.toContain("--thinking");
});

it("Modellwechsel vor dem ersten Prompt erreicht den neuen Prozess", async () => {
  const { adapter, ctx, gestartet } = sitzung("rpc");
  const handle = await adapter.start({ adapter: "pi", project: "/tmp" }, ctx);
  await adapter.steer(handle, { kind: "configure", model: "av-evo/qwen4-35b" }, ctx);
  await adapter.steer(handle, { kind: "prompt", text: "go" }, ctx);
  expect(gestartet[0]).toContain("av-evo/qwen4-35b");
});

it("Denkaufwand: die Auswahl nennt die Stufen der laufenden Sitzung, nicht die Grundmenge", async () => {
  // Messlauf 29.12.2026 an echter pi-RPC: `strata/qwen3.8-flash-next-iq3_s` nimmt
  // `off, low, medium, xhigh`; `minimal`, `high`, `max` schließt seine thinkingLevelMap aus.
  const { adapter, ctx, prozesse } = sitzung("rpc", {
    model: "strata/qwen3-8",
    befehl: fileURLToPath(new URL("./fixtures/pi-tabelle.sh", import.meta.url)),
  });
  const vorher = (await adapter.models?.()) ?? [];
  expect(vorher.find((m) => m.id === "strata/qwen3-8")?.efforts).toContain("high");
  const handle = await adapter.start({ adapter: "pi", project: process.cwd(), prompt: "go" }, ctx);
  prozesse[0]!.stufen = ["off", "low", "medium", "xhigh"];
  prozesse[0]!.ereignis({ type: "agent_settled" });
  await new Promise<void>((resolve) => setImmediate(resolve));
  const nachher = (await adapter.models?.()) ?? [];
  const eintrag = nachher.find((m) => m.id === "strata/qwen3-8")!;
  expect(eintrag.efforts).toEqual(["off", "low", "medium", "xhigh"]);
  expect(eintrag.efforts).not.toContain("minimal");
  expect(nachher.find((m) => m.id === "abyss/denkt-nein")?.efforts).toBeUndefined();
  expect(prozesse[0]!.gesendet).toContainEqual({ type: "get_available_thinking_levels", id: expect.any(String) });
  void handle;
});
