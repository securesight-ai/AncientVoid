import { describe, expect, it } from "vitest";
import { ExternalReadings } from "../../packages/contracts/src/hostmetrics/external.ts";
import { latestRows, toReadings } from "./powermeter.mjs";

const report = { std_tag: 1.5, kosten_tag: 0.43, ct_kwh: 29.87, je_geraet: { pc: { wh_tag: 120 }, nas: { wh_tag: 0 } } };
const csv = "zeit,geraet,quelle,sekunden,watt\r\n2026-12-29 10:00,pc,cpu,60.0,30.0\r\n2026-12-29 10:01,pc,cpu,60.0,42.0\r\nkaputt\r\n";

describe("powermeter-Brücke", () => {
  it("nimmt je Quelle die jüngste Zeile", () => {
    expect(latestRows(csv)).toEqual([{ time: "2026-12-29 10:01", device: "pc", source: "cpu", watts: 42 }]);
  });

  it("schreibt das Format des Hubs und nennt Geräte ohne frische Messung", () => {
    const out = ExternalReadings.parse(toReadings(report, csv));
    expect(out.points.find((p) => p.key === "pc:cpu:watts")?.value).toBe(42);
    expect(out.points.find((p) => p.key === "cost_today")?.value).toBe(0.43);
    expect(out.points.find((p) => p.key === "nas:watts")).toMatchObject({ value: null, reason: "keine Messung in den letzten 5 Minuten" });
  });

  it("zeigt ohne Messzeit heute keine 0", () => {
    const out = toReadings({ ...report, std_tag: 0 }, "");
    expect(out.points.find((p) => p.key === "cost_today")?.value).toBeNull();
  });
});
