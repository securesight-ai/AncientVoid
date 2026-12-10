import { describe, expect, it, vi } from "vitest";
import { createPforte, type PforteGesuch } from "../../../src/features/inference/application/pforte.ts";
import { askGatekeeperModel } from "../../../src/features/gatekeeper/index.ts";

/**
 * EPIC-P106 T106.74: der Fall wanderte aus `packages/core/test/modules/inference/pforte.test.ts`
 * hierher, weil `askGatekeeperModel` jetzt im Hub-Feature liegt. Geprüft wird dieselbe
 * Grenze (BUG-0272 Rest): das Labeln geht als Hintergrund durch dieselbe Pforte und
 * verdrängt keinen laufenden Zug. Die Pforte selbst bleibt Kernmodul und wird hier
 * nur als Port-Durchreicher benutzt.
 */
const endpoint = "strata/qwen3.8-flash-next-iq3_s";

const gesuch = (teil: Partial<PforteGesuch> & { inhaber: string }): PforteGesuch => ({
  endpoint,
  priorität: "interaktiv",
  warum: "Zug",
  promptToken: null,
  maxToken: null,
  ...teil,
});

/** Ein Versprechen, das der Test selbst freigibt — damit ein Zug belegt wartet. */
async function offen() {
  let resolve!: () => void;
  const done = new Promise<void>((r) => {
    resolve = r;
  });
  return { done, freigeben: () => resolve() };
}

describe("Gatekeeper-Modell durch die Inferenz-Pforte", () => {
  it("askGatekeeperModel erkennt den Endpoint an der Modellangabe und stört den Zug nicht", async () => {
    const pforte = createPforte({ engines: [{ provider: "strata", slots: 1, leaseMs: 0, maxWaitMs: 5_000 }] });
    const { done, freigeben } = await offen();
    const zug = pforte.durchlassen(gesuch({ inhaber: "943797b3" }), () => done);
    await vi.waitFor(() => expect(pforte.zustand(endpoint)?.plaetze.length).toBe(1));

    const fetches: string[] = [];
    const antwort = async () => {
      fetches.push("gatekeeper");
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "tool_risk: READ_ONLY\nsecurity_gate: CLEAN" }, logprobs: { content: [] } }],
        }),
      );
    };
    const urteil = askGatekeeperModel(
      { url: "http://127.0.0.1:8080/v1", model: "strata/qwen3.8-flash-next-iq3_s", fetch: antwort as unknown as typeof fetch, pforte },
      "Bash",
      { command: "ls" },
      null,
    );
    await vi.waitFor(() => expect(pforte.zustand(endpoint)?.wartende.map((w) => w.inhaber)).toEqual(["gatekeeper"]));
    expect(fetches).toEqual([]); // der Zug hält den Platz — Labeln wartet

    freigeben();
    await zug;
    const verdict = await urteil;
    expect(fetches).toEqual(["gatekeeper"]);
    expect(verdict.toolRisk).toBe("READ_ONLY");
    expect(verdict.securityGate).toBe("CLEAN");
  });
});
