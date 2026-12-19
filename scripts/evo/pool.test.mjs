import { expect, test } from "vitest";
import { plan } from "./pool.mjs";

test("two small models fit and their unused reservations count", () => {
  const running = [{ limit: 14, busy: 1 }];
  expect(plan(44, 4, running, 17)).toEqual([]);
  expect(plan(33, 4, running, 17)).toBeNull();
});
test("only idle models can be replaced, unknown memory fails closed", () => {
  const idle = { limit: 17, busy: 0 };
  expect(plan(42, 17, [idle], 41)).toEqual([idle]);
  expect(plan(42, 17, [{ ...idle, busy: 1 }], 41)).toBeNull();
  expect(plan(NaN, 0, [], 14)).toBeNull();
});
