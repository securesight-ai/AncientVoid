import { describe, expect, it } from "vitest";
import { mirror, spiegel } from "./retarget-spiegel.mjs";

const job = (name, conclusion, status = "completed") => ({ name, status, conclusion });
const NAMES = ["verify", "e2e-pr"];

describe("retarget-spiegel: Jobs eines Retarget-Laufs → Check-Runs am PR-Kopf (BUG-0411)", () => {
  it("übernimmt Erfolg und SKIPPED der Quell-Jobs unter den Namen des Rulesets", () => {
    const out = spiegel([job("retarget / verify", "success"), job("retarget / e2e-scope", "success"), job("retarget / e2e-pr", "skipped")]);
    expect(out.map((c) => [c.name, c.conclusion])).toEqual([["verify", "success"], ["e2e-pr", "skipped"]]);
    expect(out.every((c) => c.faithful)).toBe(true);
  });

  it("meldet ein rotes verify rot, nicht grün", () => {
    const [verify] = spiegel([job("retarget / verify", "failure"), job("retarget / e2e-pr", "skipped")]);
    expect(verify.conclusion).toBe("failure");
    expect(verify.faithful).toBe(true);
  });

  it("timed_out und cancelled bleiben bei ihrem Ergebnis", () => {
    expect(spiegel([job("retarget / verify", "timed_out"), job("retarget / e2e-pr", "cancelled")]).map((c) => c.conclusion)).toEqual(["timed_out", "cancelled"]);
  });

  it("ein fehlender Quell-Job ist Rot mit benanntem Grund, kein grüner Spiegel", () => {
    const [verify, e2e] = spiegel([job("retarget / verify", "success")]);
    expect(verify.conclusion).toBe("success");
    expect(e2e.conclusion).toBe("failure");
    expect(e2e.faithful).toBe(false);
    expect(e2e.output.title).toContain("retarget / e2e-pr: fehlt im Lauf");
  });

  it("ein abgebrochener Lauf ohne gestartete Jobs spiegelt durchgehend Rot", () => {
    expect(spiegel([]).map((c) => [c.name, c.conclusion, c.faithful])).toEqual(NAMES.map((n) => [n, "failure", false]));
  });

  it("läuft ein Job noch oder meldet neutral, wird das nicht als Erfolg übernommen", () => {
    expect(spiegel([job("retarget / verify", null, "in_progress"), job("retarget / e2e-pr", "neutral")]).map((c) => c.conclusion)).toEqual(["failure", "failure"]);
  });

  it("legt beide Check-Runs am Kopf-SHA an und beendet rot, wenn einer keine Übernahme ist", () => {
    const calls = [];
    const api = (method, path, body) => {
      calls.push([method, path, body]);
      return { jobs: [job("retarget / verify", "success")] };
    };
    expect(mirror({ repo: "a/b", runId: "7", sha: "abc" }, api)).toBe(false);
    const posts = calls.filter((c) => c[0] === "POST");
    expect(posts.map((c) => [c[2].name, c[2].head_sha, c[2].conclusion])).toEqual([["verify", "abc", "success"], ["e2e-pr", "abc", "failure"]]);
  });
});
