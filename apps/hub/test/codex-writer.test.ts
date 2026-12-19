import { expect, test } from "vitest";
import { staleGeneration } from "../src/features/sessions/infrastructure/codex-writer.ts";

test("only an obsolete, quiet worker of this session may be released", () => {
  const fifo = "/w/ancientvoid-abc.12345678.log.in";
  const current = "ancientvoid-abc.abcdef12.log";
  expect(staleGeneration("/w", "abc", fifo, current, 120001)).toBe(true);
  expect(staleGeneration("/w", "abc", fifo, current, 1000)).toBe(false);
  expect(staleGeneration("/w", "abc", fifo, current, Number.NaN)).toBe(false);
  expect(staleGeneration("/w", "abc", fifo, "ancientvoid-abc.12345678.log", 300000)).toBe(false);
  expect(staleGeneration("/w", "abc", fifo, "other", 300000)).toBe(false);
  expect(staleGeneration("/w", "abc", fifo.replace("abc","def"), current, 300000)).toBe(false);
});

import { vi } from "vitest";
import { SessionResume, type SessionResumeDeps } from "../src/features/sessions/application/resume-session.ts";

test("confirmed writer repair resumes the same native thread once, only after release", async () => {
  const session = { record: { status: "error", adapter: "codex", nativeSessionId: "native" }, activities: new Map(), workdir: "/work" };
  const releaseWriter = vi.fn().mockResolvedValueOnce("busy").mockResolvedValue(null);
  const continueStopped = vi.fn().mockResolvedValue({ ok: true });
  const deps = {
    steerQueue: new Map(), interruption: { settled: vi.fn(), writerConflict: () => true },
    open: { openStopped: () => session, continueStopped }, once: () => false,
    lead: { guard: () => null }, registry: { get: () => ({ capabilities: { resume: { hub: true, ref: "native" } } }) },
    isShuttingDown: () => false, emitPrompt: vi.fn(), emitSystem: vi.fn(), releaseWriter,
  };
  const resume = new SessionResume(deps as unknown as SessionResumeDeps);
  expect((await resume.resume("id", "human")).ok).toBe(false);
  expect(releaseWriter).not.toHaveBeenCalled();
  expect(await resume.resume("id", "human", true)).toEqual({ ok: false, detail: "busy" });
  expect(continueStopped).not.toHaveBeenCalled();
  expect((await resume.resume("id", "human", true)).ok).toBe(true);
  expect(releaseWriter).toHaveBeenCalledWith("id","native","/work");
  expect(continueStopped).toHaveBeenCalledTimes(1);
  expect(session.record.nativeSessionId).toBe("native");
});
