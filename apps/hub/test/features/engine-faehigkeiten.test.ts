import { describe, expect, it } from "vitest";
import { createEngineModelle } from "../../src/features/inference/application/engine-modelle.ts";
import { faehigkeitenAusModellListe } from "../../src/features/inference/domain/faehigkeiten.ts";

/** Die Antwort des laufenden Strata (`GET /v1/models`, 29.12.2026) — so gemeldet, nicht erfunden. */
const STRATA = {
  object: "list",
  data: [
    {
      id: "qwen3.8-flash-next-iq3_s",
      owned_by: "strata",
      context_length: 262144,
      max_model_len: 262136,
      architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
    },
  ],
};

describe("Engine meldet Modell-Fähigkeiten", () => {
  it("liest Fenster und Bildfähigkeit aus der gemeldeten Liste", () => {
    expect(faehigkeitenAusModellListe("strata", STRATA)).toEqual([
      { engine: "strata", modell: "qwen3.8-flash-next-iq3_s", kontextFenster: 262144, bilder: true },
    ]);
  });

  it("lässt die Bildfähigkeit offen, wenn die Engine nichts meldet — nichts geraten", () => {
    expect(faehigkeitenAusModellListe("x", { data: [{ id: "nur-text", max_model_len: 8192 }] })).toEqual([
      { engine: "x", modell: "nur-text", kontextFenster: 8192, bilder: null },
    ]);
  });

  it("wirft Zeilen ohne Modellnamen weg und eine Antwort ohne Liste als leer", () => {
    expect(faehigkeitenAusModellListe("x", { data: [{ id: "" }, { id: "ok" }] })).toHaveLength(1);
    expect(faehigkeitenAusModellListe("x", { object: "list" })).toEqual([]);
  });
});

function leser(engines: { id: string; url: string; apiKeyFile: string }[], antwort: (url: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>) {
  const abgerufen: string[] = [];
  const dienst = createEngineModelle({
    engines,
    httpGet: async (url, init) => {
      abgerufen.push(url);
      void init;
      return antwort(url);
    },
    readFile: async () => "geheim\n",
    now: () => Date.parse("2026-12-29T17:00:00.000Z"),
  });
  return { dienst, abgerufen };
}

describe("Engine-Leser im Hub", () => {
  it("hängt /metrics ab und fragt die Modell-Liste derselben Basis", async () => {
    const { dienst, abgerufen } = leser([{ id: "strata", url: "http://127.0.0.1:8080/metrics", apiKeyFile: "" }], async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(STRATA),
    }));
    const sicht = await dienst.ansicht();
    expect(abgerufen).toEqual(["http://127.0.0.1:8080/v1/models"]);
    expect(sicht.modelle[0]).toMatchObject({ engine: "strata", bilder: true });
    expect(sicht.fehler).toEqual([]);
  });

  it("fragt nicht zweimal, solange die Antwort frisch ist", async () => {
    const { dienst, abgerufen } = leser([{ id: "strata", url: "http://127.0.0.1:8080/metrics", apiKeyFile: "" }], async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(STRATA),
    }));
    await dienst.ansicht();
    await dienst.ansicht();
    expect(abgerufen).toHaveLength(1);
  });

  it("nennt den Grund in Alltagssprache, wenn die Engine ablehnt — und liefert die übrigen", async () => {
    const { dienst } = leser(
      [
        { id: "strata", url: "http://127.0.0.1:8080/metrics", apiKeyFile: "" },
        { id: "abyss", url: "http://127.0.0.1:9090/metrics", apiKeyFile: "" },
      ],
      async (url) => (url.includes("9090") ? { ok: false, status: 401, text: async () => "" } : { ok: true, status: 200, text: async () => JSON.stringify(STRATA) }),
    );
    const sicht = await dienst.ansicht();
    expect(sicht.modelle).toHaveLength(1);
    expect(sicht.fehler[0]?.engine).toBe("abyss");
    expect(sicht.fehler[0]?.satz).toContain("lehnt den Schlüssel ab");
  });
});
