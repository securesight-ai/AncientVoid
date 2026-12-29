import { describe, expect, it } from "vitest";
import { applyOrder, movedOrder } from "../../../src/features/overview/domain/manual-order.ts";

describe("Die von Hand gesetzte Reihenfolge der Unterhaltungen", () => {
  const liste = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const schlüssel = (x: { id: string }) => x.id;

  it("holt die gespeicherten Plätze nach vorn, der Rest bleibt dahinter", () => {
    expect(applyOrder(liste, ["c", "a"], schlüssel).map((x) => x.id)).toEqual(["c", "a", "b"]);
  });

  it("lässt die Reihenfolge in Ruhe, wenn nichts gespeichert ist", () => {
    expect(applyOrder(liste, [], schlüssel).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("setzt eine gezogene Unterhaltung vor das Ziel", () => {
    expect(movedOrder(["a", "b", "c", "d"], "d", "b")).toEqual(["a", "d", "b", "c"]);
  });

  it("ändert nichts, wenn dieselbe Unterhaltung gemeint ist oder das Ziel fehlt", () => {
    expect(movedOrder(["a", "b"], "a", "a")).toEqual(["a", "b"]);
    expect(movedOrder(["a", "b"], "x", "a")).toEqual(["a", "b"]);
    expect(movedOrder(["a", "b"], "b", "fehlt")).toEqual(["a", "b"]);
  });
});
