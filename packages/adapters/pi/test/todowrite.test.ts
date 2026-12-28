import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import register from "../extensions/todowrite.ts";

interface Registered {
  name?: unknown;
  execute?: (id: unknown, params: { todos?: unknown }) => Promise<{ content: { type: string; text: string }[]; details: { todos?: unknown; error?: unknown }; isError?: boolean }>;
}

/** Was pi nach dem Laden tut: `session_start` melden; `vorhanden` sind die Werkzeuge der anderen Extensions. */
function load(vorhanden: string[] = []): Registered {
  let tool: Registered = {};
  let start = () => {};
  register({
    registerTool(spec) {
      tool = spec as Registered;
    },
    getAllTools: () => vorhanden.map((name) => ({ name })),
    on: (_event, handler) => {
      start = handler;
    },
  });
  expect(tool).toEqual({}); // beim Laden angemeldet, beendete ein zweites `todowrite` pi (ADR-0174)
  start();
  return tool;
}

describe("pi todowrite extension (T119.9)", () => {
  it("ersetzt die Liste und meldet dieselbe Batch-Form in Inhalt und details", async () => {
    const tool = load();
    expect(tool.name).toBe("todowrite");
    const out = await tool.execute!("c1", { todos: [{ content: "Lesen", status: "in_progress" }, { content: "Schreiben", status: "pending" }] });
    expect(out.isError).toBeUndefined();
    expect(JSON.parse(out.content[0]!.text)).toEqual({
      todos: [{ content: "Lesen", status: "in_progress" }, { content: "Schreiben", status: "pending" }],
    });
    expect(out.details.todos).toEqual([
      { content: "Lesen", status: "in_progress" },
      { content: "Schreiben", status: "pending" },
    ]);
  });

  it("bringt eine andere Extension schon todowrite mit, bleibt es bei deren Werkzeug", () => {
    expect(load(["read", "todowrite"])).toEqual({});
  });

  it("der Schnipsel nennt den Namen nicht noch einmal — pi druckt ihn dahinter („- todowrite: …“)", () => {
    const tool = load() as Registered & { promptSnippet?: string };
    expect(tool.promptSnippet).toBeTruthy();
    expect(tool.promptSnippet!.toLowerCase().startsWith("todowrite")).toBe(false);
  });

  it("unlesbare todos lassen den vorigen Stand stehen", async () => {
    const tool = load();
    await tool.execute!("c1", { todos: [{ content: "A", status: "completed" }] });
    const bad = await tool.execute!("c2", { todos: [{ status: "pending" }] });
    expect(bad.isError).toBe(true);
    expect(bad.details.todos).toEqual([{ content: "A", status: "completed" }]);
  });

  it("ein unbekannter Status ist ein Lesefehler, nicht heimlich pending", async () => {
    const tool = load();
    await tool.execute!("c1", { todos: [{ content: "A", status: "completed" }] });
    const bad = await tool.execute!("c2", { todos: [{ content: "A", status: "done" }] });
    expect(bad.isError).toBe(true);
    expect(bad.details.todos).toEqual([{ content: "A", status: "completed" }]);
  });

  it("ohne Status ist ein Eintrag offen", async () => {
    const tool = load();
    const out = await tool.execute!("c1", { todos: [{ content: "A" }] });
    expect(out.details.todos).toEqual([{ content: "A", status: "pending" }]);
  });

  it("das Installationsskript legt die Extension unter PI_CODING_AGENT_DIR ab", () => {
    const root = mkdtempSync(join(tmpdir(), "pi-todowrite-"));
    try {
      const script = fileURLToPath(new URL("../install-todowrite.sh", import.meta.url));
      const run = spawnSync("bash", [script], { env: { ...process.env, PI_CODING_AGENT_DIR: root }, encoding: "utf8" });
      expect(run.status).toBe(0);
      const dest = join(root, "extensions", "ancientvoid-todowrite.ts");
      expect(readFileSync(dest, "utf8")).toContain('name: "todowrite"');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
