import { describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type * as Versprechen from "node:fs/promises";
import { FileTailer, scrubFile } from "../src/tmux-io.ts";
import { secretGuard } from "@ancientvoid/contracts";

// Wie viel scrubFile am Stück liest: die Länge jedes Leseauftrags, den die Funktion dem Dateihandle übergibt.
const geleseneLaengen = vi.hoisted((): number[] => []);
vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof Versprechen>();
  return {
    ...fs,
    open: async (...args: Parameters<typeof fs.open>) => {
      const fh = await fs.open(...args);
      const lesen = fh.read.bind(fh) as (puffer: Buffer, offset: number, laenge: number, position: number) => Promise<{ bytesRead: number; buffer: Buffer }>;
      Object.defineProperty(fh, "read", {
        value: async (puffer: Buffer, offset: number, laenge: number, position: number) => {
          geleseneLaengen.push(laenge);
          return lesen(puffer, offset, laenge, position);
        },
      });
      return fh;
    },
  };
});

// "echo <wert> | sudo -S id" macht den Wert zu einem Geheimnis, das der Wächter sich merkt:
// zehn Bytes Wert, zehn Sterne — die Schreibweise ersetzt Byte für Byte.
const BEFEHL = "echo zaunkoenig | sudo -S id";
const MASKIERT = "echo ********** | sudo -S id\n";
const ZEILEN_BYTE = 1000; // teilt 262 144 nicht: jede Stückgrenze fällt in eine Zeile

async function logDatei(inhalt: string | Buffer): Promise<{ dir: string; log: string }> {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-scrub-stuecke-"));
  const log = join(dir, "pane.log");
  await writeFile(log, inhalt);
  return { dir, log };
}

function volleZeile(text: string): string {
  return `${text}${".".repeat(ZEILEN_BYTE - 1 - text.length)}\n`;
}

describe("scrubFile in Stücken (BUG-0491)", () => {
  it("liest ein langes Log in Stücken zu höchstens 256 KiB — der Speicher wächst nicht mit dem Log", async () => {
    const { dir, log } = await logDatei(volleZeile("abc 0007 ").repeat(12 * 1024)); // 12 288 000 Bytes
    geleseneLaengen.length = 0;
    await scrubFile(log);
    expect(geleseneLaengen.length).toBeGreaterThanOrEqual(47); // 12 288 000 / 262 144 Bytes, aufgerundet
    expect(Math.max(...geleseneLaengen)).toBeLessThanOrEqual(256 * 1024);
    await rm(dir, { recursive: true, force: true });
  });

  it("maskiert Zeilen über Stückgrenzen hinweg, auch die vor der Zeile, die das Geheimnis nennt", async () => {
    const zeilen: string[] = [];
    for (let n = 0; n < 1500; n++) {
      // 1,5 MB, sechs Stücke: fünf Grenzen, jede mitten in einer Zeile, die Maskierung verlangt —
      // den Befehl oder den Wert allein (ab Zeile 50, gelernt aus Zeile 0). Mehrbytezeichen stehen mit dabei.
      const text = n % 100 === 50 ? `hier steht zaunkoenig ohne Befehl ${n}` : `${BEFEHL} ü😀 ${n}`;
      zeilen.push(`${text}${".".repeat(ZEILEN_BYTE - 1 - Buffer.byteLength(text))}\n`);
    }
    const { dir, log } = await logDatei(zeilen.join(""));
    await scrubFile(log);
    const buf = await readFile(log);
    expect(buf.length).toBe(1500 * ZEILEN_BYTE);
    expect(buf.includes(Buffer.from("zaunkoenig"))).toBe(false);
    const nachher = new TextDecoder("utf-8", { fatal: true }).decode(buf).split("\n");
    // Jede Zeile behält ihre Länge — die Byte-Offsets im Log bleiben gültig; der Rest hinter dem letzten `\n` ist leer.
    expect(nachher.map((zeile) => Buffer.byteLength(zeile ?? ""))).toEqual([...Array<number>(1500).fill(ZEILEN_BYTE - 1), 0]);
    expect(nachher[50]).toMatch(/^hier steht \*{10} ohne Befehl 50/);
    expect(nachher[262]).toMatch(/^echo \*{10} \| sudo -S id ü😀 262/); // die Grenze bei 262 144 Bytes
    await rm(dir, { recursive: true, force: true });
  });

  it("maskiert die letzte Zeile ohne Zeilenende, auch wenn sie allein im letzten Stück steht", async () => {
    const { dir, log } = await logDatei(`${volleZeile("abc").repeat(300)}${BEFEHL}`);
    await scrubFile(log);
    const nachher = await readFile(log, "utf8");
    expect(nachher.length).toBe(300 * ZEILEN_BYTE + BEFEHL.length);
    expect(nachher).toMatch(/echo \*{10} \| sudo -S id$/);
    await rm(dir, { recursive: true, force: true });
  });

  it("eine Spanne fasst nur ihre Zeilen — der Tailer übergibt nur, was neu ist", async () => {
    const erste = "echo amselkoeni | sudo -S id\n"; // ein anderes Geheimnis, das die Spanne nicht fasst
    const mitte = "Mitte\n";
    const { dir, log } = await logDatei(erste + mitte + MASKIERT.replace("**********", "zaunkoenig"));
    await scrubFile(log, Buffer.byteLength(erste), Buffer.byteLength(erste + mitte) + MASKIERT.length);
    expect(await readFile(log, "utf8")).toBe(erste + mitte + MASKIERT);
    await scrubFile(log);
    expect(await readFile(log, "utf8")).toBe(MASKIERT + mitte + MASKIERT);
    await rm(dir, { recursive: true, force: true });
  });

  it("lässt ungültiges UTF-8 unberührt und maskiert die Zeilen danach", async () => {
    const kaputt1 = Buffer.from([0xff, 0xfe, 0x61, 0x0a]);
    const kaputt2 = Buffer.from([0xc3, 0x28, 0x0a]);
    const { dir, log } = await logDatei(Buffer.concat([kaputt1, Buffer.from(`${BEFEHL}\n`), kaputt2, Buffer.from("Ende\n")]));
    await scrubFile(log);
    const buf = await readFile(log);
    expect(buf.length).toBe(kaputt1.length + BEFEHL.length + 1 + kaputt2.length + 5);
    expect(buf.subarray(0, 4).equals(kaputt1)).toBe(true);
    expect(buf.includes(kaputt2)).toBe(true);
    expect(buf.includes(Buffer.from("zaunkoenig"))).toBe(false);
    await rm(dir, { recursive: true, force: true });
  });

  it("eine leere Datei und eine Spanne hinter dem Ende ändern nichts", async () => {
    const { dir, log } = await logDatei("nichts zu tun\n");
    await scrubFile(log, 1000, 2000);
    await writeFile(join(dir, "leer.log"), "");
    await scrubFile(join(dir, "leer.log"));
    expect(await readFile(log, "utf8")).toBe("nichts zu tun\n");
    expect(await readFile(join(dir, "leer.log"))).toEqual(Buffer.alloc(0));
    await rm(dir, { recursive: true, force: true });
  });
});

// Ein Wert, den kein anderer Test nennt: ob der Wächter ihn schon kennt, entscheidet, was die Nacharbeit kostet.
const WERT = "brachpieper7";

describe("Nacharbeit am Ende eines Workers (BUG-0491, ADR-0174)", () => {
  async function tailerLog(inhalt: string, startOffset = 0): Promise<{ dir: string; log: string; tailer: FileTailer; zeilen: string[] }> {
    const { dir, log } = await logDatei(inhalt);
    const tailer = new FileTailer(log, startOffset);
    const zeilen: string[] = [];
    tailer.onLine((zeile) => zeilen.push(zeile));
    await tailer.start();
    tailer.stop();
    return { dir, log, tailer, zeilen };
  }

  it("ein neuer Tailer, nichts gelernt: die Nacharbeit beginnt hinter den ausgelieferten Zeilen", async () => {
    const { dir, tailer, zeilen } = await tailerLog(`hier steht ${WERT} ohne Befehl\nzweite Zeile\nohne Ende`);
    expect(zeilen).toEqual([`hier steht ${WERT} ohne Befehl`, "zweite Zeile"]);
    expect(tailer.nacharbeitVon()).toBe(Buffer.byteLength(`hier steht ${WERT} ohne Befehl\nzweite Zeile\n`));
    await rm(dir, { recursive: true, force: true });
  });

  it("ein während des Laufs gelernter Wert: von 0, und die frühere Zeile ist auf der Platte maskiert", async () => {
    const { dir, log, tailer } = await tailerLog(`hier steht ${WERT} ohne Befehl\nzweite Zeile\n`);
    expect(await readFile(log, "utf8")).toContain(WERT); // beim Lesen noch unbekannt
    secretGuard.redact(`Sudo pw ist ${WERT}`, { fromUser: true });
    expect(tailer.nacharbeitVon()).toBe(0);
    await scrubFile(log, tailer.nacharbeitVon());
    const nachher = await readFile(log, "utf8");
    expect(nachher).toBe(`hier steht ${"*".repeat(WERT.length)} ohne Befehl\nzweite Zeile\n`);
    await rm(dir, { recursive: true, force: true });
  });

  it("ein übernommener Tailer: immer von 0", async () => {
    const { dir, tailer } = await tailerLog(`früher\nhier steht ${WERT} ohne Befehl\n`, Buffer.byteLength("früher\n"));
    expect(tailer.nacharbeitVon()).toBe(0);
    await rm(dir, { recursive: true, force: true });
  });
});
