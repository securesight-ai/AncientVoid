import { describe, expect, it } from "vitest";
import { createExternalSource } from "../../../src/features/hostmetrics/application/external.ts";
import { sumComponentPower } from "../../../src/features/hostmetrics/domain/power.ts";
import { externalCommand } from "../../../src/features/hostmetrics/infrastructure/probes.ts";

/** ADR-0186: externe Messprogramme. */

const readings = (value: number | null = 42) =>
  JSON.stringify({ format: "ancientvoid.messwerte/1", points: [{ key: "pc:w", device: "pc", label: "CPU", unit: "W", value, powerDomain: "cpu-package:0" }] });
const settle = () => new Promise((resolve) => setImmediate(resolve));

function source(run: () => Promise<string>) {
  const clock = { now: 0 };
  return { clock, src: createExternalSource({ id: "pm", intervalSec: 60, nowMs: () => clock.now, run }) };
}

describe("externe Messquelle", () => {
  it("zählt in keiner Summe, auch wenn das Programm eine Domäne behauptet", async () => {
    const { src } = source(async () => readings());
    await src.read();
    await settle();
    const points = await src.read();
    expect(points).toMatchObject([{ key: "ext:pm:pc:w", group: "power", source: "pm", value: 42, powerDomain: null }]);
    expect(sumComponentPower(points).watts).toBeNull();
  });

  it("wartet nicht auf ein hängendes Programm und startet es nicht doppelt", async () => {
    let calls = 0;
    const { clock, src } = source(() => (calls++, new Promise<string>(() => {})));
    expect(await src.read()).toEqual([]);
    clock.now = 600_000;
    expect(await src.read()).toEqual([]);
    expect(calls).toBe(1);
  });

  it("meldet Fehler und fremde Formate, bis ein Lauf wieder gelingt", async () => {
    let out = '{"format":"ancientvoid.messwerte/2","points":[]}';
    const { clock, src } = source(async () => out);
    await src.read();
    await settle();
    await expect(src.read()).rejects.toThrow("ancientvoid.messwerte/1");
    out = readings(null);
    clock.now = 60_000;
    await expect(src.read()).rejects.toThrow();
    await settle();
    expect(await src.read()).toMatchObject([{ value: null, reason: "nicht gemeldet" }]);
  });

  it("lässt veraltete Werte fallen, wenn kein neuer Lauf fertig wird", async () => {
    let hang = false;
    const { clock, src } = source(() => (hang ? new Promise<string>(() => {}) : Promise.resolve(readings())));
    await src.read();
    await settle();
    hang = true;
    clock.now = 181_000;
    expect(await src.read()).toEqual([]);
  });

  it("meldet ein fehlendes Programm", async () => {
    await expect(externalCommand(["/nicht/da"])).rejects.toThrow("ENOENT");
  });
});
