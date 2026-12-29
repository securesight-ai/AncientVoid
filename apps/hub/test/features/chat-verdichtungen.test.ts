import { describe, expect, it } from "vitest";
import { createVerdichtungsLaeufe, verdichtungslaeufe, type LaufEreignis, type LaufSitzung } from "../../src/features/chat/infrastructure/verdichtungs-laeufe.ts";

/** Ein Ereignis mit einer Meldeart — alles andere für die Verdichtung gleichgültig ist. */
const ereignis = (art: string, ts: string): LaufEreignis => ({ ts, payload: { kind: art } });
const sitzung: LaufSitzung = { id: "s1", adapter: "pi", model: "deepseek-v4.1" };

describe("chat: Verdichtungsläufe aus dem Ereignisstom", () => {
  it("paart Beginn und Ende über alle Meldungsvarianten", () => {
    const laeufe = verdichtungslaeufe([
      ereignis("claude.compaction_start", "2026-12-29T07:00:00.000Z"),
      ereignis("claude.compaction_end", "2026-12-29T07:01:30.000Z"),
      ereignis("pi.auto_compaction_start", "2026-12-29T08:00:00.000Z"),
      ereignis("pi.auto_compaction_end", "2026-12-29T08:20:00.000Z"),
    ]);
    expect(laeufe.map((l) => [l.harness, l.seconds])).toEqual([["claude", 90], ["pi", 1200]]);
  });

  it("lässt einen unvollständigen Lauf weg — ein Anfang ohne Ende ist keine Dauer", () => {
    expect(verdichtungslaeufe([ereignis("acp.compaction_start", "2026-12-29T07:00:00.000Z")])).toEqual([]);
    expect(verdichtungslaeufe([ereignis("acp.compaction_end", "2026-12-29T07:00:00.000Z")])).toEqual([]);
  });

  it("wirft Messrauschen unter einer Sekunde weg", () => {
    expect(verdichtungslaeufe([
      ereignis("codex.compaction_start", "2026-12-29T07:00:00.000Z"),
      ereignis("codex.compaction_end", "2026-12-29T07:00:00.400Z"),
    ])).toEqual([]);
  });

  it("paart das Ende mit dem neuesten Beginn — verwaiste Anfänge bleiben draußen", () => {
    const laeufe = verdichtungslaeufe([
      ereignis("pi.compaction_start", "2026-12-29T00:00:00.000Z"),
      ereignis("pi.compaction_start", "2026-12-29T04:00:00.000Z"),
      ereignis("pi.compaction_end", "2026-12-29T04:02:00.000Z"),
    ]);
    expect(laeufe).toEqual([{ startedAt: "2026-12-29T04:00:00.000Z", seconds: 120, ok: true, harness: "pi" }]);
  });

  it("wirft ein Paar weg, das länger als zwei Stunden ist", () => {
    expect(verdichtungslaeufe([
      ereignis("pi.compaction_start", "2026-12-29T00:00:00.000Z"),
      ereignis("pi.compaction_end", "2026-12-29T08:00:00.000Z"),
    ])).toEqual([]);
  });

  it("merkt sich einen Fehlschlag als Fehlschlag", () => {
    const lauf = verdichtungslaeufe([
      ereignis("pi.compaction_start", "2026-12-29T07:00:00.000Z"),
      { ts: "2026-12-29T07:05:00.000Z", payload: { kind: "pi.compaction_end", ok: false } },
    ]);
    expect(lauf[0]).toMatchObject({ seconds: 300, ok: false });
  });
});

/** Eine Attrappe der Tabelle: sie sammelt die Zeilen und gibt sie in derselben Ordnung zurück. */
function fakeDb(zeilen: Record<string, unknown>[] = []) {
  const gesammelt: Record<string, unknown>[] = [...zeilen];
  return {
    zeilen: gesammelt,
    prepare: () => ({
      run: (...args: unknown[]) => {
        gesammelt.push({ session_id: args[0], started_at: args[1], adapter: args[3], model: args[4], seconds: args[5] });
      },
      all: () => gesammelt,
    }),
  };
}

/** Eine Quelle ohne alte Verläufe: nur das, was live ankommt, wird gemerkt. */
const ohneAlt = { sessions: () => [], events: async () => [] as LaufEreignis[] };

describe("chat: Messtabelle und Aggregat", () => {
  it("merkt einen laufenden Lauf erst mit seinem Ende", () => {
    const db = fakeDb();
    const laeufe = createVerdichtungsLaeufe(db, ohneAlt);
    laeufe.notiz(sitzung, [ereignis("pi.compaction_start", "2026-12-29T07:00:00.000Z")]);
    expect(db.zeilen).toEqual([]);
    laeufe.notiz(sitzung, [ereignis("pi.compaction_end", "2026-12-29T07:02:00.000Z")]);
    expect(db.zeilen[0]).toMatchObject({ adapter: "pi", model: "deepseek-v4.1", seconds: 120 });
  });

  it("bildet die Mitte je Adapter und Modell aus den letzten Läufen", async () => {
    const db = fakeDb([
      { adapter: "pi", model: "qwen4", seconds: 40 },
      { adapter: "pi", model: "qwen4", seconds: 80 },
      { adapter: "pi", model: "qwen4", seconds: 160 },
      { adapter: "claude", model: "opus", seconds: 61 },
    ]);
    const antwort = await createVerdichtungsLaeufe(db, ohneAlt).ansicht();
    expect(antwort.grundlagen).toContainEqual({ adapter: "pi", model: "qwen4", medianSeconds: 80, laufen: 3 });
    expect(antwort.grundlagen).toContainEqual({ adapter: "claude", model: "opus", medianSeconds: 61, laufen: 1 });
    expect(antwort.gesamt).toBe(4);
  });

  it("füllt beim ersten Blick die alten Verläufe nach — und nur einmal", async () => {
    let gelesen = 0;
    const db = fakeDb();
    const laeufe = createVerdichtungsLaeufe(db, {
      sessions: () => [sitzung],
      events: async () => {
        gelesen += 1;
        return [ereignis("pi.compaction_start", "2026-12-28T07:00:00.000Z"), ereignis("pi.compaction_end", "2026-12-28T07:19:00.000Z")];
      },
    });
    const erste = await laeufe.ansicht();
    const zweite = await laeufe.ansicht();
    expect(erste.grundlagen).toEqual([{ adapter: "pi", model: "deepseek-v4.1", medianSeconds: 1140, laufen: 1 }]);
    expect(zweite).toEqual(erste);
    expect(gelesen).toBe(1);
  });
});
