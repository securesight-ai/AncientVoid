import { expect, it } from "vitest";
import { reportServices } from "../../../src/features/connections/infrastructure/config.ts";

const service = { owner: "tablet", kind: "strix", id: "local", statusUrl: "http://127.0.0.1/health", reportsUrl: "https://service.example/reports" };

it("trennt identische Dienstnamen je Gerät und lehnt doppelte Einträge ab", () => {
  expect(reportServices.parse([service, { ...service, owner: "laptop" }])).toHaveLength(2);
  expect(reportServices.safeParse([service, service]).success).toBe(false);
});

it.each(["kein Ziel", "file:///tmp/x", "http://service.example", "https://user@example.com", "https://example.com/?x=1", "https://example.com/#test"])("weist ungültige Berichtsziele zurück (%s)", (url) => {
  expect(reportServices.safeParse([{ ...service, statusUrl: url }]).success).toBe(false);
  expect(reportServices.safeParse([{ ...service, reportsUrl: url }]).success).toBe(false);
});
