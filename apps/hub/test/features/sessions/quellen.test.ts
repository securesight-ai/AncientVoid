import { describe, expect, it } from "vitest";
import { quellenAusSchritten, type QuellSchritt } from "../../../src/features/sessions/domain/quellen.ts";

/**
 * Plan Punkt 3: Quellen einer Antwort. Die Abläufe sind anonymisierte echte Muster —
 * Claude-Lese-Werkzeug, Befehlszeile bei pi und FreeHand, Suchwerkzeug mit Treffern.
 */
const WURZELN = ["/home/kaib/repos/AncientVoid"];

function nutze(payload: Record<string, unknown>): QuellSchritt { return { type: "tool_use", payload }; }
function ergebnis(payload: Record<string, unknown>): QuellSchritt { return { type: "tool_result", payload }; }

describe("Quellen einer Antwort (Punkt 3)", () => {
  it("Datei aus dem Lese-Werkzeug — offnenErlaubt, weil sie im freigegebenen Ordner liegt", () => {
    const quelle = quellenAusSchritten([
      nutze({ tool: "Read", id: "1", input: { file_path: "/home/kaib/repos/AncientVoid/docs/notiz.md" } }),
    ], WURZELN, "/home/kaib/repos/AncientVoid");
    expect(quelle.unterlagen).toEqual([
      { pfad: "/home/kaib/repos/AncientVoid/docs/notiz.md", name: "notiz.md", offnenErlaubt: true },
    ]);
    expect(quelle.netz).toEqual([]);
  });

  it("relativer Pfad aus einem Lesebefehl wird gegen den Gesprächsordner geprüft", () => {
    const quelle = quellenAusSchritten([
      nutze({ name: "Bash", id: "2", input: { command: "rg -n Fenster apps/hub/src && cat docs/stoerfall-kriterien.md" } }),
    ], WURZELN, "/home/kaib/repos/AncientVoid");
    const namen = quelle.unterlagen.map((u) => u.name);
    expect(namen).toContain("stoerfall-kriterien.md");
    expect(quelle.unterlagen.find((u) => u.name === "stoerfall-kriterien.md")?.offnenErlaubt).toBe(true);
  });

  it("Abruf über die Befehlszeile zählt als geöffnetes Netz", () => {
    const quelle = quellenAusSchritten([
      nutze({ name: "Bash", id: "3", input: { command: "curl -s 127.0.0.1:7373/api/health | jq -c .deployment" } }),
    ], WURZELN, "/home/kaib/repos/AncientVoid");
    expect(quelle.netz.map((n) => n.grund)).toContain("geoeffnet");
    expect(quelle.netz.some((n) => n.url.includes("/api/health"))).toBe(true);
  });

  it("Suchtreffer bleiben Treffer — mit Titel, aber nicht als Öffnung", () => {
    const quelle = quellenAusSchritten([
      nutze({ tool: "WebSearch", id: "4", input: { query: "qwen vision input_modalities" } }),
      ergebnis({ tool_use_id: "4", content: "Treffer: [Qwen-Vision](https://qwen.example/vision) und [VLLM](https://docs.vllm.example/offline)" }),
    ], WURZELN, "/home/kaib/repos/AncientVoid");
    expect(quelle.netz.length).toBe(2);
    expect(quelle.netz.every((n) => n.grund === "suchtreffer")).toBe(true);
    expect(quelle.netz[0]).toMatchObject({ domain: "qwen.example", titel: "Qwen-Vision" });
  });

  it("derselbe Treffer, danach geöffnet, gilt als geöffnet", () => {
    const quelle = quellenAusSchritten([
      nutze({ tool: "WebSearch", id: "5", input: { query: "x" } }),
      ergebnis({ tool_use_id: "5", content: "[A](https://example.org/a)" }),
      nutze({ tool: "WebFetch", id: "6", input: { url: "https://example.org/a" } }),
    ], WURZELN, "/home/kaib/repos/AncientVoid");
    expect(quelle.netz).toHaveLength(1);
    expect(quelle.netz[0]).toMatchObject({ url: "https://example.org/a", grund: "geoeffnet" });
  });

  it("Pfad außerhalb freigegebener Ordner wird genannt, aber nicht zum Öffnen angeboten", () => {
    const quelle = quellenAusSchritten([
      nutze({ tool: "Read", id: "7", input: { file_path: "/etc/passwd" } }),
    ], WURZELN, "/home/kaib/repos/AncientVoid");
    expect(quelle.unterlagen).toEqual([{ pfad: "/etc/passwd", name: "passwd", offnenErlaubt: false }]);
  });

  it("andere Schemata als http(s) gehören nicht in die Liste", () => {
    const quelle = quellenAusSchritten([
      nutze({ name: "Bash", id: "8", input: { command: "cat file:///etc/shadow" } }),
      ergebnis({ tool_use_id: "8", output: "siehe file:///etc/shadow" }),
    ], WURZELN, "/home/kaib/repos/AncientVoid");
    expect(quelle.netz).toEqual([]);
  });

  it("die Liste sagt, dass sie eine Erkennung ist, und zählt die geprüften Schritte", () => {
    const quelle = quellenAusSchritten([
      { type: "answer", payload: { text: "fertige Antwort" } },
      nutze({ tool: "Read", id: "9", input: { file_path: "/home/kaib/repos/AncientVoid/a.md" } }),
      ergebnis({ tool_use_id: "9", content: "inhalt" }),
    ], WURZELN, "/home/kaib/repos/AncientVoid");
    expect(quelle.vollstaendig).toBe(false);
    expect(quelle.schritte).toBe(2);
  });
});
