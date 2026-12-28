import { expect, it } from "vitest";
import { parseTrials, rank } from "../../src/features/evaluation/domain/harness-ranking.ts";

const csv = `harness,model,effort,benchmark,task,verdict,cost_usd,agent_s,harness_version,attempt
a,M,high,B,"one, test",pass,1,1,v1,1
a,M,high,B,"one, test",fail,1,1,v1,2
b,M,high,B,"one, test",pass,3,2,v1,1
b,M,high,B,"one, test",pass,3,2,v1,2
b,M,high,B,"one, test",infra-excluded,,,v1,
`;
it("gewichtet nur vergleichbare Versuche und lässt Infrastrukturfehler aus", () => {
  const rows = parseTrials(csv);
  expect(rows).toHaveLength(2);
  expect(rank(rows, [100, 0, 0])[0].harness).toBe("b");
  expect(rank(rows, [0, 100, 0])[0].harness).toBe("a");
  expect(rank(rows, [0, 0, 0])).toEqual([]);
  expect(rank([...rows, { ...rows[0], benchmark: "other" }], [1, 0, 0])).toEqual([]);
  expect(rank(rows.slice(0, 1), [1, 0, 0])).toEqual([]);
});
it("weist Formatdrift, Duplikate und fehlende Kosten aus", () => {
  expect(() => parseTrials(csv.replace("verdict", "status"))).toThrow();
  expect(() => parseTrials(csv + csv.split("\n")[1])).toThrow();
  const rows = parseTrials(csv.replace("pass,1", "pass,"));
  expect(rank(rows, [50, 50, 0])).toEqual([]);
  expect(rank(rows, [100, 0, 0])).toHaveLength(2);
});

it("berechnet die Streuung über Aufgaben und vergleicht nur dieselben Versuchssätze", () => {
  const other = csv.split("\n")[1].replace("one, test", "two");
  const rows = parseTrials(csv + other);
  expect(rows[0].quality).toBe(0.75);
  expect(rows[0].standardError).toBeCloseTo(0.25);
  expect(rows[1].standardError).toBeNull();
  expect(rank(parseTrials(csv.replace("pass,3,2,v1,2", "pass,3,2,v1,3")), [1, 0, 0])).toEqual([]);
});

it("weist beschädigte Anführungszeichen und übergroße Spaltenzahlen ab", () => {
  expect(() => parseTrials(csv.replace("one, test", 'one"bad", test'))).toThrow();
  expect(() => parseTrials(csv.split("\n").slice(0, 2).map((line) => line + Array.from({length: 300}, (_, i) => "," + i).join("")).join("\n"))).toThrow();
});
