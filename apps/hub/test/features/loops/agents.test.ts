import { describe, expect, it } from "vitest";
import { basicFeatures, type AdapterCapabilities, type LoopCapabilities } from "@ancientvoid/contracts";
import type { RegisteredAdapter } from "../../../src/composition/adapter-registry.ts";
import { headlessCommand, loopAgents, withAgentCommand, withAgentOptions, type LoopAgent } from "../../../src/features/loops/domain/agents.ts";

/** ADR-0140: Standard-Agenten, Befehl nach Vorlage — die Live-belegten Formen vom 01.12.2026. */
const claude: LoopAgent = { id: "claude", argv: ["claude", "-p", "--dangerously-skip-permissions", "{prompt}"], model: ["--model", "{model}"] };
const cursor: LoopAgent = {
  id: "cursor",
  argv: ["cursor-agent", "-p", "--output-format", "text", "--trust", "--force", "--", "{prompt}"],
  model: ["--model", "{model}"],
};
const hermes: LoopAgent = { id: "hermes", argv: ["hermes", "chat", "-q", "{prompt}"] };

const registered = (id: string, headless?: AdapterCapabilities["headless"]): RegisteredAdapter => ({
  id,
  module: "test",
  adapter: {} as RegisteredAdapter["adapter"],
  capabilities: { reasoning: false, tools: false, cost: false, steer: false, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ modelChoice: headless?.model ? "start" : "none" }), ...(headless ? { headless } : {}) },
});

describe("headlessCommand (ADR-0140)", () => {
  it("setzt das Modell vor den Prompt-Teil — vor einem „--“, das den Prompt abtrennt", () => {
    expect(headlessCommand(claude, "opus")).toBe("claude -p --dangerously-skip-permissions --model opus {prompt}");
    expect(headlessCommand(cursor, "sonnet")).toBe("cursor-agent -p --output-format text --trust --force --model sonnet -- {prompt}");
  });

  it("ohne Modell bleibt die Standardform; {prompt} bleibt für den Zug stehen", () => {
    expect(headlessCommand(cursor)).toBe("cursor-agent -p --output-format text --trust --force -- {prompt}");
    expect(headlessCommand(claude, "")).toBe("claude -p --dangerously-skip-permissions {prompt}");
  });

  it("ohne {prompt} oder mit Leerraum in einem Teil gibt es keinen Befehl (fail loud)", () => {
    expect(() => headlessCommand({ argv: ["x", "-p"] })).toThrow(/\{prompt\}/);
    expect(() => headlessCommand({ argv: ["/eigene tools/x", "{prompt}"] })).toThrow(/Leerraum/);
    expect(() => headlessCommand(cursor, "zwei wörter")).toThrow(/Leerraum/);
  });
});

describe("loopAgents", () => {
  const source = { list: () => [registered("dummy"), registered("cursor", { argv: cursor.argv, model: ["--model", "{model}"] }), registered("hermes", { argv: hermes.argv })] };

  it("sind die Adapter mit erklärtem headless, in Registry-Reihenfolge", () => {
    expect(loopAgents(source)).toEqual([cursor, hermes]);
  });
});

describe("withAgentOptions", () => {
  const caps: LoopCapabilities = {
    agents: "hub",
    intake: ["prompt", "backlog"],
    modes: ["goal-gate"],
    riskyModes: [],
    orchestrators: [],
    controls: ["pause", "resume"],
    gates: ["verify"],
    asks: "none",
    options: [
      { key: "target", label: "Ziel", kind: "text", required: true },
      { key: "command", label: "Agenten-Befehl", kind: "text", required: true, placeholder: "alt" },
      { key: "maxTurns", label: "Turn-Limit", kind: "text" },
    ],
  };

  it("ein hub-getriebener Loop mit Befehl bekommt „agent“ und „model“ vor dem Befehl; der Befehl ist nur ohne Agent Pflicht", () => {
    const out = withAgentOptions(caps, [claude, hermes]);
    expect(out.options.map((o) => o.key)).toEqual(["target", "agent", "model", "command", "maxTurns"]);
    expect(out.options.find((o) => o.key === "agent")).toMatchObject({
      kind: "select",
      choices: [{ value: "claude", label: "claude" }, { value: "hermes", label: "hermes" }, { value: "", label: "Eigener Befehl (unten)" }],
    });
    expect(out.options.find((o) => o.key === "model")).toMatchObject({ kind: "model", of: "agent" });
    expect(out.options.find((o) => o.key === "command")).toMatchObject({ required: false, requiredUnless: "agent" });
    // die Eingabe bleibt unberührt
    expect(caps.options[1]).toMatchObject({ required: true });
    expect(caps.options[1]!.requiredUnless).toBeUndefined();
  });

  it("ohne Standard-Agenten, ohne Befehls-Option oder für fremde Agenten bleibt alles wie es war", () => {
    expect(withAgentOptions(caps, [])).toEqual(caps);
    expect(withAgentOptions({ ...caps, options: [caps.options[0]!] }, [claude])).toEqual({ ...caps, options: [caps.options[0]!] });
    expect(withAgentOptions({ ...caps, agents: "external" }, [claude])).toEqual({ ...caps, agents: "external" });
  });
});

describe("withAgentCommand", () => {
  const agents = () => [cursor, hermes];

  it("Agent und Modell werden zur Standardform; {prompt} bleibt für den Zug", () => {
    expect(withAgentCommand({ target: "T1", agent: "cursor", model: "claude-sonnet-5" }, agents)).toEqual({
      target: "T1",
      agent: "cursor",
      model: "claude-sonnet-5",
      command: "cursor-agent -p --output-format text --trust --force --model claude-sonnet-5 -- {prompt}",
    });
  });

  it("ein direkt gegebener Befehl gewinnt; ohne Agent bleibt alles wie es ist", () => {
    expect(withAgentCommand({ agent: "cursor", command: "eigener {prompt}" }, agents).command).toBe("eigener {prompt}");
    expect(withAgentCommand({ command: "x {prompt}" }, agents)).toEqual({ command: "x {prompt}" });
    expect(withAgentCommand({ target: "T" }, undefined)).toEqual({ target: "T" });
  });

  it("unbekannter Agent oder ein Modell, das der Harness nicht nimmt: laut abgelehnt", () => {
    expect(() => withAgentCommand({ agent: "deepseek" }, agents)).toThrow(/deepseek/);
    expect(() => withAgentCommand({ agent: "hermes", model: "x" }, agents)).toThrow(/nimmt kein Modell/);
  });
});
