import { afterEach, describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import { appendFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JournalReader } from "../../../src/features/sessions/infrastructure/journal-reader.ts";

const starts: number[] = [];
vi.mock("node:fs", async (original) => {
  const real = await original<typeof fs>();
  return {
    ...real,
    createReadStream: (path: string, options: { start: number }) => {
      starts.push(options.start);
      return real.createReadStream(path, options);
    },
  };
});

const line = (seq: number, text = "ä".repeat(300)) =>
  `${JSON.stringify({ seq, ts: "2026-12-23T00:00:00Z", sessionId: "s", type: "system", summary: "x", payload: { text }, blobRef: null })}\n`;

describe("JournalReader", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    starts.length = 0;
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
  });
  const journal = async (content: string) => {
    const dir = await mkdtemp(join(tmpdir(), "av-journal-"));
    dirs.push(dir);
    const path = join(dir, "events.jsonl");
    await writeFile(path, content);
    return path;
  };
  const read = async (reader: JournalReader, path: string, after: number) => {
    const seqs: number[] = [];
    for await (const e of reader.after(path, after)) seqs.push(e.seq);
    return seqs;
  };
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

  it("springt beim zweiten Lesen in die Nähe der Stelle und liefert dasselbe", async () => {
    const path = await journal(range(1, 4000).map((n) => line(n)).join(""));
    const reader = new JournalReader();
    expect(await read(reader, path, 0)).toEqual(range(1, 4000));
    for (const after of [0, 1, 777, 2500, 3999, 4000, 9000]) expect(await read(reader, path, after)).toEqual(range(after + 1, 4000));
    const size = fs.statSync(path).size;
    expect(starts.at(-2)).toBeGreaterThan(size * 0.75); // afterSeq 4000: nur noch das Ende
    expect(starts[1]).toBe(0);
  });

  it("verliert kein Ereignis, wenn Altbestand unsortiert liegt", async () => {
    // Ein älterer Block liegt hinter jüngeren Ereignissen, Sprungmarken fallen mitten hinein.
    const order = [...range(1, 999), ...range(2001, 3000), ...range(1000, 2000), ...range(3001, 4000)];
    const path = await journal(order.map((n) => line(n)).join(""));
    const reader = new JournalReader();
    await read(reader, path, 0);
    for (const after of [0, 999, 1500, 2400, 3000, 3500]) expect((await read(reader, path, after)).sort((a, b) => a - b)).toEqual(range(after + 1, 4000));
  });

  it("liest Angehängtes, auch wenn die letzte Zeile beim ersten Mal unvollständig war", async () => {
    const half = line(2001);
    const path = await journal(range(1, 2000).map((n) => line(n)).join("") + half.slice(0, 100));
    const reader = new JournalReader();
    expect(await read(reader, path, 1990)).toEqual(range(1991, 2000));
    await appendFile(path, half.slice(100) + line(2002));
    expect(await read(reader, path, 1999)).toEqual([2000, 2001, 2002]);
  });

  it("vergisst die Marken, wenn die Datei kürzer wurde", async () => {
    const path = await journal(range(1, 3000).map((n) => line(n)).join(""));
    const reader = new JournalReader();
    await read(reader, path, 0);
    await writeFile(path, line(1) + line(2));
    expect(await read(reader, path, 0)).toEqual([1, 2]);
  });
});
