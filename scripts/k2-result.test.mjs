import { expect, test } from "vitest";
import { evaluateFrames } from "./k2-result.mjs";

const measure = (renders, events = [[1, 99], [2, 100], [3, 150], [4, 200]]) =>
  evaluateFrames(new Map(events), renders, 100, 200, 200);

test("kein Erfolg ohne Messwerte, auch bei leerem Journal", () => {
  expect(measure({}, []).pass).toBe(false);
  expect(measure({ 1: 102 }).pass).toBe(false);
});

test("fehlende DOM-Zeilen im Messfenster machen den Lauf ungültig", () => {
  expect(measure({ 2: 105 }).pass).toBe(false);
});

test("nur Emit-Zeit bestimmt das Fenster, spätes Rendern zählt mit", () => {
  expect(measure({ 1: 800, 2: 110, 3: 350, 4: 900 })).toMatchObject({
    pass: true, n: 2, min: 10, max: 200, p95: 200,
  });
  expect(measure({ 2: 110, 3: 351 }).pass).toBe(false);
});

test("negative Latenz und ungültige Zeitstempel sind keine gültigen Messungen", () => {
  expect(measure({ 2: 99, 3: 151 }).pass).toBe(false);
  expect(measure({ 2: 110 }, [[2, NaN]]).pass).toBe(false);
});
