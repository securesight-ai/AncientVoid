import { expect, test } from "vitest";
import { plan } from "./pool.mjs";

const calm = "full avg10=0.00 avg60=0.00 avg300=0.00 total=0";

test("two small models fit and their unused reservations count", () => {
  const running = [{ limit: 14, busy: 1 }];
  expect(plan(44, 4, running, 17, calm)).toEqual([]);
  expect(plan(33, 4, running, 17, calm)).toBeNull();
});
test("only idle models can be replaced, unknown memory fails closed", () => {
  const idle = { limit: 17, busy: 0 };
  expect(plan(42, 17, [idle], 41, calm)).toEqual([idle]);
  expect(plan(42, 17, [{ ...idle, busy: 1 }], 41, calm)).toBeNull();
  expect(plan(NaN, 0, [], 14, calm)).toBeNull();
});

test("pressure blocks a new model even with free page cache, but allows a short spike", () => {
  const sustained =
    "some avg10=25.00 avg60=24.00 avg300=10.30 total=184\nfull avg10=20.00 avg60=21.00 avg300=16.95 total=123\n";
  expect(plan(51, 0, [], 24, sustained)).toBeNull();
  expect(plan(84, 0, [], 41, sustained)).toEqual([]);
  expect(
    plan(51, 0, [], 24, sustained.replace("avg60=21.00", "avg60=1.00")),
  ).toEqual([]);
  expect(plan(51, 0, [], 24, "invalid")).toBeNull();
});

test("NemoChonk needs its own slot and the host reserve", () => {
  const idle = { limit: 14, busy: 0 };
  expect(plan(75, 0, [], 60, calm)).toBeNull();
  expect(plan(80, 14, [idle], 60, calm)).toEqual([idle]);
  expect(plan(95, 14, [{ ...idle, busy: 1 }], 60, calm)).toBeNull();
});
