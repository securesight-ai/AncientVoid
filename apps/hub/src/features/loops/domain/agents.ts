import type { LoopCapabilities, LoopOption } from "@ancientvoid/contracts";

// Die Form des Harness-Registers, strukturell kopiert: das Feature importiert nicht nach `core`,
// die Komposition reicht das Register durch dieselbe Form (ADR-0146).
interface HarnessAdapterEntry {
  id: string;
  capabilities: { headless?: { argv: string[]; model?: string[] } | undefined };
}

/**
 * ADR-0140: die Agenten hub-getriebener Loops (ralph-hub) kommen aus dem Katalog des Hubs —
 * jeder Adapter mit erklärter Standardform für einen Zug ohne Menschen (`capabilities.headless`).
 * Der Hub setzt die Wahl in den Befehl um; der Connector sieht weiterhin nur `options.command`.
 */

/** Ein Harness als Loop-Agent: die Standardform und ob er beim Start ein Modell nimmt. */
/** `model` fehlt: der Harness nimmt beim Start kein Modell (die Testkit-Invariant hält beides zusammen). */
export interface LoopAgent {
  id: string;
  argv: string[];
  model?: string[];
}

export interface LoopAgentsSource {
  list(): readonly HarnessAdapterEntry[];
}

const LOOP_AGENT_OPTION = "agent";
const LOOP_MODEL_OPTION = "model";
const LOOP_COMMAND_OPTION = "command";

/** Alle registrierten Adapter mit erklärtem `headless`, in der Reihenfolge der Registry. */
export function loopAgents(source: LoopAgentsSource): LoopAgent[] {
  return source.list().flatMap((registered) => {
    const headless = registered.capabilities.headless;
    if (!headless) return [];
    return [{ id: registered.id, argv: [...headless.argv], ...(headless.model ? { model: [...headless.model] } : {}) }];
  });
}

/**
 * Der Befehl eines Loop-Zugs aus der Standardform, eine Zeile (Loops trennen nach Leerraum):
 * der Modellteil steht vor dem Prompt-Teil — vor einem `--`, das den Prompt abtrennt.
 * `{prompt}` bleibt stehen und wird je Zug ersetzt.
 */
export function headlessCommand(agent: Pick<LoopAgent, "argv" | "model">, model?: string): string {
  const prompt = agent.argv.indexOf("{prompt}");
  if (prompt < 0) throw new Error("headless ohne „{prompt}“ — kein Befehl für einen Loop-Zug");
  const modelArg = model && agent.model ? agent.model.map((part) => part.replaceAll("{model}", model)) : [];
  const split = [...agent.argv, ...modelArg].find((part) => /\s/.test(part));
  if (split !== undefined) throw new Error(`headless-Teil „${split}“ enthält Leerraum — Loops übergeben den Befehl als eine Zeile`);
  const at = prompt > 0 && agent.argv[prompt - 1] === "--" ? prompt - 1 : prompt;
  const argv = [...agent.argv];
  argv.splice(at, 0, ...modelArg);
  return argv.join(" ");
}

/**
 * Die Optionen „agent“ und „model“ vor dem Befehl eines hub-getriebenen Loops; der Befehl wird
 * nur ohne Agent geschuldet. Nur mit mindestens einem Standard-Agenten — sonst bleibt alles wie es war.
 */
export function withAgentOptions(caps: LoopCapabilities, agents: readonly LoopAgent[]): LoopCapabilities {
  if (caps.agents !== "hub" || agents.length === 0) return caps;
  const command = caps.options.findIndex((o) => o.key === LOOP_COMMAND_OPTION);
  if (command < 0 || caps.options.some((o) => o.key === LOOP_AGENT_OPTION || o.key === LOOP_MODEL_OPTION)) return caps;
  const agent: LoopOption = {
    key: LOOP_AGENT_OPTION,
    label: "Agent",
    kind: "select",
    choices: [...agents.map((a) => ({ value: a.id, label: a.id })), { value: "", label: "Eigener Befehl (unten)" }],
  };
  const model: LoopOption = { key: LOOP_MODEL_OPTION, label: "Modell", kind: "model", of: LOOP_AGENT_OPTION };
  const options = [...caps.options];
  options.splice(
    command,
    1,
    agent,
    model,
    { ...caps.options[command]!, required: false, requiredUnless: LOOP_AGENT_OPTION, placeholder: "Expertenweg: überschreibt den Agenten, z. B. claude -p {prompt}" },
  );
  return { ...caps, options };
}

/**
 * `agent` (+ `model`) werden zum Befehl; ein direkt gegebener Befehl gewinnt. Der entstandene
 * Befehl gehört zur Startvorgabe im Snapshot (K7) — ein Neustart hängt nicht am damaligen Katalog.
 */
export function withAgentCommand(options: Record<string, string>, agents?: () => LoopAgent[]): Record<string, string> {
  const id = options[LOOP_AGENT_OPTION]?.trim();
  if (!id || options[LOOP_COMMAND_OPTION]?.trim()) return options;
  const agent = agents?.().find((a) => a.id === id);
  if (!agent) throw new Error(`Agent „${id}“ startet keinen Zug ohne Menschen — Befehl angeben oder einen anderen Agenten wählen`);
  const model = options[LOOP_MODEL_OPTION]?.trim();
  if (model && !agent.model) throw new Error(`Agent „${id}“ nimmt kein Modell`);
  return { ...options, [LOOP_COMMAND_OPTION]: headlessCommand(agent, model || undefined) };
}
