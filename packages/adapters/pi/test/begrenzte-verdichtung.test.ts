import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import register, { type Anfrage, type Aufruf, type ModelRegistry, type Pi, type Verdichtung } from "../extensions/compaction.ts";

type Handler = (event: unknown, ctx: unknown) => Promise<Verdichtung | undefined>;

/**
 * Fund 25.12.2026: pis kumulative Zusammenfassung überwuchs bei Muse das Antwort-Budget
 * (4096 Tokens), jede Verdichtung scheiterte, der Kontext blieb bei 92 % stehen.
 * Der nachgebildete Modellaufruf antwortet wie ein Modell mit kleinem Budget.
 */
function sitzung(maxTokens: number | undefined, antworten: { text: string; stopReason: string; usage?: Record<string, number> }[]) {
  let handler: Handler | undefined;
  const pi: Pi = {
    on: (_ereignis, registriert) => void (handler = registriert),
  };
  const complete = vi.fn<ModelRegistry["complete"]>(async () => {
    const antwort = antworten.shift() ?? { text: "", stopReason: "stop" };
    return {
      content: [{ type: "text", text: antwort.text }],
      stopReason: antwort.stopReason,
      ...(antwort.usage ? { usage: antwort.usage } : {}),
    };
  });
  const serialize = vi.fn(async (messages: unknown[]) => `[User]: ${messages.length} Nachrichten`);
  register(pi, { serialize });
  const ctx = { model: { maxTokens }, modelRegistry: { complete } };
  const ereignis = (extra: Record<string, unknown> = {}) => ({
    preparation: {
      messagesToSummarize: [{ role: "user", content: "Sammle die Modelle" }],
      previousSummary: "## Goal\nAltes Ziel",
      firstKeptEntryId: "kept-1",
      tokensBefore: 61_429,
      // pi sammelt die Dateioperationen in Mengen.
      fileOps: { read: new Set(["gelesen.ts"]), written: new Set<string>(), edited: new Set(["geaendert.ts"]) },
      ...extra,
    },
  });
  return { handler: handler!, ctx, complete, serialize, ereignis };
}

const nutzertext = (aufruf: [Modell: unknown, Anfrage: Anfrage, Aufruf: Aufruf]) => aufruf[1].messages[0]!.content[0]!.text;

describe("pi compaction extension: begrenzte Zusammenfassung bei kleinem Antwort-Budget", () => {
  it("großes Antwort-Budget: pi verdichtet selbst, kein eigener Aufruf", async () => {
    const s = sitzung(131_072, [{ text: "Neu", stopReason: "stop" }]);
    expect(await s.handler(s.ereignis(), s.ctx)).toBeUndefined();
    expect(s.complete).not.toHaveBeenCalled();
  });

  it("ersetzt die vorige Zusammenfassung und hält Schnitt, Messung und Verbrauch der Verdichtung", async () => {
    const usage = { input: 41111, output: 900, cacheRead: 0, cacheWrite: 0, totalTokens: 42011 };
    const s = sitzung(4096, [{ text: "Neues Ziel", stopReason: "stop", usage }]);
    const ergebnis = await s.handler(s.ereignis(), s.ctx);
    expect(ergebnis?.compaction).toEqual({
      summary: "Neues Ziel\n\n<read-files>\ngelesen.ts\n</read-files>\n\n<modified-files>\ngeaendert.ts\n</modified-files>",
      firstKeptEntryId: "kept-1",
      tokensBefore: 61_429,
      usage,
      details: { readFiles: ["gelesen.ts"], modifiedFiles: ["geaendert.ts"] },
    });
    const aufruf = s.complete.mock.calls[0]!;
    const auftrag = nutzertext(aufruf);
    expect(auftrag).toContain("Altes Ziel");
    expect(auftrag).toContain("[User]: 1 Nachrichten");
    expect(auftrag).toContain("REPLACES the previous summary");
    // Das Limit muss in das Antwort-Budget passen, auch wo ein Token nur zwei Zeichen bringt.
    const limit = Number(auftrag.match(/at most (\d+) characters/)?.[1]);
    expect(limit).toBeGreaterThan(0);
    expect(limit).toBeLessThanOrEqual(4096 * 2);
    expect(aufruf[2]).toMatchObject({ maxTokens: 4096 });
  });

  it("das Dateiverzeichnis der vorigen Zusammenfassung bleibt erhalten", async () => {
    const s = sitzung(4096, [{ text: "Neu", stopReason: "stop" }]);
    const ergebnis = await s.handler(
      s.ereignis({ previousSummary: "## Goal\nAltes Ziel\n\n<read-files>\nalt.ts\n</read-files>", fileOps: undefined }),
      s.ctx,
    );
    expect(ergebnis?.compaction).toMatchObject({
      summary: "Neu\n\n<read-files>\nalt.ts\n</read-files>",
      details: { readFiles: ["alt.ts"], modifiedFiles: [] },
    });
  });

  it("Antwort läuft ins Budget: ein zweiter Aufruf zieht den Entwurf bis zur letzten ganzen Zeile zusammen", async () => {
    const s = sitzung(4096, [
      { text: "Entwurf Zeile 1\nEntwurf Zeile 2\nabgeschnittene Zeile", stopReason: "length", usage: { input: 10, output: 4096, totalTokens: 4106 } },
      { text: "Gekürzt", stopReason: "stop", usage: { input: 100, output: 50, totalTokens: 150 } },
    ]);
    const ergebnis = await s.handler(s.ereignis(), s.ctx);
    expect(ergebnis?.compaction.summary).toMatch(/^Gekürzt\n\n<read-files>/);
    const zweiter = nutzertext(s.complete.mock.calls[1]!);
    expect(zweiter).toContain("Entwurf Zeile 2");
    expect(zweiter).not.toContain("abgeschnittene Zeile");
    expect(ergebnis?.compaction.usage).toEqual({ input: 110, output: 4146, totalTokens: 4256 });
  });

  it("auch der zweite Aufruf läuft ins Budget: sein Entwurf bleibt, bis zur letzten ganzen Zeile", async () => {
    const s = sitzung(4096, [
      { text: "Erster Entwurf\nZeile 2\nRest", stopReason: "length" },
      { text: "Zweiter Entwurf\nZeile 2\nRest", stopReason: "length" },
    ]);
    const ergebnis = await s.handler(s.ereignis(), s.ctx);
    expect(ergebnis?.compaction.summary).toMatch(/^Zweiter Entwurf\nZeile 2\n\n<read-files>/);
    expect(s.complete).toHaveBeenCalledTimes(2);
  });

  it("der zweite Aufruf scheitert: der erste Entwurf bleibt stehen", async () => {
    const s = sitzung(4096, [
      { text: "Erster Entwurf\nZeile 2\nRest", stopReason: "length" },
      { text: "", stopReason: "error" },
    ]);
    const ergebnis = await s.handler(s.ereignis(), s.ctx);
    expect(ergebnis?.compaction.summary).toMatch(/^Erster Entwurf\nZeile 2\n\n<read-files>/);
  });

  it("der erste Aufruf scheitert beim Provider: pi verdichtet selbst und meldet den Grund, ohne zweiten eigenen Aufruf", async () => {
    const s = sitzung(4096, [{ text: "", stopReason: "error" }]);
    expect(await s.handler(s.ereignis(), s.ctx)).toBeUndefined();
    expect(s.complete).toHaveBeenCalledTimes(1);
  });

  it("Abbruch während des zweiten Aufrufs hinterlässt keine Verdichtung", async () => {
    const s = sitzung(4096, [
      { text: "Entwurf\nZeile 2\nRest", stopReason: "length" },
      { text: "Halb", stopReason: "aborted" },
    ]);
    expect(await s.handler(s.ereignis(), s.ctx)).toBeUndefined();
  });

  it("geteilter Zug: der Vorlauf des laufenden Zuges gehört in die Zusammenfassung", async () => {
    const s = sitzung(4096, [{ text: "Neu", stopReason: "stop" }]);
    await s.handler(s.ereignis({ turnPrefixMessages: [{ role: "user", content: "Vorlauf" }] }), s.ctx);
    expect(s.serialize).toHaveBeenCalledWith([{ role: "user", content: "Sammle die Modelle" }, { role: "user", content: "Vorlauf" }]);
  });

  it("das Installationsskript legt die Extension unter PI_CODING_AGENT_DIR ab", () => {
    const root = mkdtempSync(join(tmpdir(), "pi-compaction-"));
    try {
      const script = fileURLToPath(new URL("../install-compaction.sh", import.meta.url));
      const run = spawnSync("bash", [script], { env: { ...process.env, PI_CODING_AGENT_DIR: root }, encoding: "utf8" });
      expect(run.status).toBe(0);
      expect(readFileSync(join(root, "extensions", "ancientvoid-compaction.ts"), "utf8")).toContain('"session_before_compact"');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
