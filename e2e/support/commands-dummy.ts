import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import type { Adapter } from "@ancientvoid/contracts";

/**
 * EPIC-P114 T114.9: Test-Doppel, das Shell-Aufrufe meldet. Jede Zeile des Auftrags nach der
 * ersten ist ein Befehl; so entstehen in einem Test-Hub wiederkehrende Befehlsfolgen, ohne
 * ein echtes Programm. Nur für die E2E-Suite (`hubOptions: { commandsDummy: true }`).
 */
export function createAdapter(config?: Readonly<Record<string, unknown>>): Adapter {
  const base = createDummy(config);
  return {
    ...base,
    async start(spec, ctx) {
      const commands = (spec.prompt ?? "").split("\n").slice(1).map((line) => line.trim()).filter(Boolean);
      for (const [i, command] of commands.entries()) {
        ctx.emit({ type: "tool_use", summary: "tool_use", payload: { id: `c${i}`, name: "Bash", input: { command } } });
        ctx.emit({ type: "tool_result", summary: "tool_result", payload: { toolUseId: `c${i}`, content: "ok" } });
      }
      return base.start(spec, ctx);
    },
  };
}
