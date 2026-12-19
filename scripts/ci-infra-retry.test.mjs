import { describe, expect, it } from "vitest";
import { isInfraFailure, retryIfInfra } from "./ci-infra-retry.mjs";

const run = (over = {}) => ({ id: 7, conclusion: "failure", run_attempt: 1, event: "pull_request", ...over });
const deps = (logs, calls = []) => ({
  jobs: async () => Object.keys(logs).map((n, i) => ({ id: i + 1, name: n, conclusion: "failure" })),
  log: async (id) => Object.values(logs)[id - 1],
  rerunFailed: async (id) => calls.push(id),
});

describe("ci-infra-retry", () => {
  it("erkennt den 503 beim Checkout als Infrastruktur", () => {
    expect(isInfraFailure("##[error]fatal: unable to access 'https://github.com/o/r/': The requested URL returned error: 503")).toBe(true);
  });
  it("wiederholt nie einen Testfehler, auch wenn nebenbei ein Netzfehler im Log steht", () => {
    expect(isInfraFailure("The requested URL returned error: 503\n FAIL  apps/hub/test/x.test.ts > a")).toBe(false);
    expect(isInfraFailure(" FAIL  a.test.ts")).toBe(false);
  });
  it("startet einmal neu bei reinem Infrastrukturfehler", async () => {
    const calls = [];
    const r = await retryIfInfra(run(), deps({ verify: "The runner has received a shutdown signal" }, calls));
    expect(r.action).toBe("rerun");
    expect(calls).toEqual([7]);
  });
  it("lässt rot, wenn nur ein Job Infrastruktur ist", async () => {
    const calls = [];
    const r = await retryIfInfra(run(), deps({ a: "lost communication with the server", b: "Test Files  1 failed" }, calls));
    expect(r.action).toBe("skip");
    expect(calls).toEqual([]);
  });
  it("wiederholt nur beim ersten Versuch und nur PR-Läufe", async () => {
    const calls = [];
    const d = deps({ verify: "lost communication with the server" }, calls);
    expect((await retryIfInfra(run({ run_attempt: 2 }), d)).action).toBe("skip");
    expect((await retryIfInfra(run({ event: "push" }), d)).action).toBe("skip");
    expect((await retryIfInfra(run({ conclusion: "success" }), d)).action).toBe("skip");
    expect(calls).toEqual([]);
  });
});
