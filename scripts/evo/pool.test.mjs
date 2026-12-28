import { expect, test } from "vitest";
import { plan } from "./pool.mjs";

const calm = "full avg10=0.00 avg60=0.00 avg300=0.00 total=0";
const idle = (limit, used) => ({ limit, used, busy: 0 });

test("two small models fit and their unused reservations count", () => {
  const running = [{ limit: 14, used: 4, busy: 1 }];
  expect(plan(60, 48, running, 17, calm)).toEqual([]);
  expect(plan(60, 39, running, 17, calm)).toBeNull();
});
test("only idle models can be replaced, unknown memory fails closed", () => {
  expect(plan(100, 42, [idle(17, 17)], 41, calm)).toEqual([idle(17, 17)]);
  expect(plan(100, 42, [{ ...idle(17, 17), busy: 1 }], 41, calm)).toBeNull();
  expect(plan(NaN, 0, [], 14, calm)).toBeNull();
  expect(plan(50, NaN, [], 14, calm)).toBeNull();
});

test("pressure blocks a new model even with free page cache, but allows a short spike", () => {
  const sustained =
    "some avg10=25.00 avg60=24.00 avg300=10.30 total=184\nfull avg10=20.00 avg60=21.00 avg300=16.95 total=123\n";
  expect(plan(100, 51, [], 24, sustained)).toBeNull();
  expect(plan(100, 84, [], 41, sustained)).toEqual([]);
  expect(
    plan(100, 51, [], 24, sustained.replace("avg60=21.00", "avg60=1.00")),
  ).toEqual([]);
  expect(plan(100, 51, [], 24, "invalid")).toBeNull();
});

test("Im 96-GiB-Gesamtbudget koennen grosse Modelle nebeneinander stehen", () => {
  expect(plan(200, 75, [], 60, calm)).toBeNull();
  expect(plan(200, 80, [idle(14, 14)], 60, calm)).toEqual([]);
  expect(plan(200, 95, [{ ...idle(14, 14), busy: 1 }], 60, calm)).toEqual([]);
});

test("Gemessene Belegung vom 23.12.2026: Qwen4 und Muse passen nebeneinander", () => {
  const qwen4 = idle(46, 46);
  expect(plan(200, 87, [], 46, calm)).toEqual([]);
  expect(plan(70, 58, [qwen4], 24, calm)).toEqual([]);
  expect(plan(60, 25, [qwen4], 24, calm)).toEqual([qwen4]);
  expect(plan(60, 25, [{ ...qwen4, busy: 1 }], 24, calm)).toBeNull();
});

test("Chat schützt das zuletzt benutzte Modell, explizite Starts weichen ältestes zuerst", () => {
  const old = { ...idle(24, 24), last: 100 };
  const recent = { ...idle(24, 24), last: 200 };
  // Budget reicht nur, wenn eines der beiden weicht: Chat darf nur das ältere nehmen.
  expect(plan(60, 30, [recent, old], 24, calm, { protectRecent: true })).toEqual([old]);
  // Reicht es nur mit dem zuletzt benutzten, verweigert der Chat statt zu verdrängen.
  expect(plan(40, 10, [recent, old], 24, calm, { protectRecent: true })).toBeNull();
  // Explizit (/warm): ältestes zuerst, das zuletzt benutzte als letztes.
  expect(plan(40, 10, [recent, old], 24, calm)).toEqual([old, recent]);
  // Nur das zuletzt benutzte unbenutzt: Chat verweigert, explizit weicht es.
  expect(plan(60, 30, [recent], 24, calm, { protectRecent: true })).toBeNull();
  expect(plan(60, 30, [recent], 24, calm)).toEqual([recent]);
});

test("Was andere Programme am Grafikspeicher halten, steht nur in der Kernel-Zahl (25.12.2026)", () => {
  // Halogen: 87 GiB Arbeitsspeicher frei, aber nur 30 GiB Grafikspeicher.
  expect(plan(30, 87, [], 46, calm)).toBeNull();
  expect(plan(30, 87, [], 24, calm)).toEqual([]);
  // Ein geladenes Modell zählt mit seiner Belegung, nicht mit seiner Reserve.
  expect(plan(30, 87, [{ ...idle(24, 7), busy: 1 }], 24, calm)).toBeNull();
  expect(plan(30, 87, [idle(24, 7)], 24, calm)).toEqual([idle(24, 7)]);
});
