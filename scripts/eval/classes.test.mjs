import { URL } from "node:url";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { readClasses } from "./classes.mjs";
import { readCorpus } from "./corpus.mjs";

describe("P87 task classes", () => {
  it("assigns klein/mittel/schwer beside the frozen corpus without changing its hash", () => {
    const corpus = readCorpus();
    const bytes = readFileSync(new URL("corpus.json", import.meta.url));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(corpus.hash);
    const { corpusHash, byClass, of, unclassified } = readClasses();
    expect(corpusHash).toBe(corpus.hash);
    expect([...byClass.klein].sort()).toEqual([
      "continue-link", "finish-gate-evidence", "halogen-endpoints", "halogen-throughput",
      "host-power", "millions-format", "notizen-route", "pi-env-files", "steer-lag-symptom",
    ]);
    expect([...byClass.mittel].sort()).toEqual([
      "halogen-rates", "inference-share", "local-image", "loop-notify-status",
      "loop-session-title", "notification-retention", "queue-steering", "session-median",
    ]);
    expect([...byClass.schwer].sort()).toEqual([
      "dark-worktree", "neu-modal", "queue-order", "sync-notices", "transcript-typo",
    ]);
    expect([...unclassified].sort()).toEqual(["k7-verstaendnis", "notizen-route-negativ"]);
    expect(of["notizen-route"]).toBe("klein");
    expect(of["session-median"]).toBe("mittel");
    expect(of["neu-modal"]).toBe("schwer");
    expect(of["k7-verstaendnis"]).toBeUndefined();
    expect(of["notizen-route-negativ"]).toBeUndefined();
  });

  it("fails loud when the class file pins another corpus or leaves a scored task out", () => {
    const dir = mkdtempSync(join(tmpdir(), "p87-classes-"));
    const file = join(dir, "classes.json");
    const { byClass } = readClasses();
    try {
      writeFileSync(file, JSON.stringify({ version: 1, corpusHash: "a".repeat(64), ...byClass }));
      expect(() => readClasses(file)).toThrow("different corpus hash");
      writeFileSync(file, JSON.stringify({
        version: 1, corpusHash: readCorpus().hash,
        klein: byClass.klein.filter((id) => id !== "notizen-route"),
        mittel: byClass.mittel, schwer: byClass.schwer,
      }));
      expect(() => readClasses(file)).toThrow("notizen-route");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
