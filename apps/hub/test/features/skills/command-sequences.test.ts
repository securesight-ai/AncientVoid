import { describe, expect, it } from "vitest";
import {
  classifyResult,
  commandRun,
  mineSequences,
  normalizeCommand,
  sequenceSteps,
  signatureParts,
  suggestScriptName,
} from "../../../src/features/skills/domain/command-sequences.ts";

const T1 = "2026-12-20T10:00:01.000Z";
const T2 = "2026-12-20T10:00:02.000Z";
const shell = (seq: number, ts: string, id: string, command: unknown) => ({ seq, ts, type: "tool_use", payload: { id, name: "Bash", input: { command } } });
const result = (seq: number, toolUseId: string, content: string, isError = false) => ({ seq, ts: T2, type: "tool_result", payload: { toolUseId, content, isError } });

describe("commandRun — Befehle aus Sitzungsereignissen (EPIC-P114 T114.8)", () => {
  it("ordnet Ergebnisse über die Aufruf-ID zu, sortiert nach seq und liest Adapter und Projekt", () => {
    const run = commandRun(
      [
        { seq: 1, ts: T1, type: "system", payload: { kind: "session.created", adapter: "pi", project: "/p" } },
        shell(3, T2, "b", "npm test"),
        shell(2, T1, "a", "npm run lint"),
        result(4, "a", "ok"),
        result(5, "b", "Process exited with code 1", true),
      ],
      "s1",
    );
    expect(run).toEqual({
      sessionId: "s1",
      adapter: "pi",
      project: "/p",
      commands: [
        { seq: 2, ts: T1, cmd: "npm run lint", error: null, exit: null },
        { seq: 3, ts: T2, cmd: "npm test", error: "exit-nonzero", exit: 1 },
      ],
      unparsed: { shellWithoutCommand: 0, unknownShape: 0 },
    });
  });

  it("zählt Shell-Aufrufe ohne Befehl und unbekannte Shell-Formen, statt sie still zu verlieren", () => {
    const run = commandRun(
      [shell(1, T1, "a", undefined), { seq: 2, ts: T1, type: "tool_use", payload: { tool: "exec_command", input: { cmd_line: "ls" } } }, shell(3, T1, "c", "  ")],
      "s1",
    );
    expect(run.unparsed).toEqual({ shellWithoutCommand: 2, unknownShape: 1 });
    expect(run.commands).toEqual([]);
  });

  it("lassen andere Werkzeuge und Ereignisse ohne Payload außen vor", () => {
    const run = commandRun(
      [
        { seq: 1, ts: T1, type: "tool_use", payload: null },
        { seq: 2, ts: T1, type: "tool_use", payload: { id: "r", name: "Read", input: { file_path: "a.md" } } },
        { seq: 3, ts: T1, type: "tool_use", payload: { tool: "shell", input: { command: "ls" } } },
      ],
      "s1",
    );
    expect(run.commands.map((c) => c.cmd)).toEqual(["ls"]);
    expect(run).toMatchObject({ adapter: null, project: null });
  });
});

describe("mineSequences — Schwelle, Lesefilter, Zeit (EPIC-P72 T72.8, EPIC-P114)", () => {
  const run = (sessionId: string, cmds: Array<[string, string | null]>, usd = 0) => ({
    sessionId,
    adapter: "pi",
    project: "/p",
    commands: cmds.map(([cmd, error], i) => ({ seq: i + 1, ts: `2026-12-20T10:0${i}:00.000Z`, cmd, error, exit: error ? 1 : null })),
    cost: { usd },
    unparsed: { shellWithoutCommand: 0, unknownShape: 0 },
  });

  it("nimmt eine Folge erst ab drei Treffern in zwei Sessions und nennt die Zeit des jüngsten Aufrufs", () => {
    const candidates = mineSequences([run("s1", [["npm run lint", null], ["npm test", null], ["npm run lint", null], ["npm test", null]]), run("s2", [["npm run lint", null], ["npm test", null]])]);
    expect(candidates).toEqual([
      { gram: "npm run lint#ok ; npm test#ok", hits: 3, sessions: ["s1", "s2"], lastSeenAt: "2026-12-20T10:03:00.000Z", score: 0, suggestion: "scripts/npm-run.mjs" },
    ]);
  });

  it("drei Treffer in einer Session reichen nicht", () => {
    const lint: [string, null] = ["npm run lint", null];
    const test: [string, null] = ["npm test", null];
    expect(mineSequences([run("s1", [lint, test, lint, test, lint, test])])).toEqual([]);
  });

  it("Lesebefehle zählen nicht als Schritt", () => {
    const candidates = mineSequences([run("s1", [["cat README.md", null], ["npm run lint", null]]), run("s2", [["git status", null], ["npm run lint", null]])]);
    expect(candidates).toEqual([]);
    expect(sequenceSteps("cat x#ok ; npm run lint#ok")).toEqual(["cat x", "npm run lint"]);
  });

  it("Signatur und Name bleiben, was das Skript bisher lieferte", () => {
    expect(signatureParts("npm run lint && git add -A | head -3", "exit-nonzero")).toEqual(["npm run lint#exit-nonzero", "git add -A#exit-nonzero", "head -<n>#exit-nonzero"]);
    expect(normalizeCommand('git commit -m "fix a" src/x.ts 12')).toBe("git commit -m <str> <path> <n>");
    expect(suggestScriptName("git push#ok ; npm test#ok")).toBe("scripts/git-push.mjs");
    expect(classifyResult("exit code 0", false)).toEqual({ error: null, exit: 0 });
  });
});
