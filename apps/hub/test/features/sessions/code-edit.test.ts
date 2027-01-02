import { describe, expect, it } from "vitest";
import { changesCode, showsPlan } from "../../../src/features/sessions/domain/code-edit.ts";

const shell = (command: string) => ({ id: "x", name: "Bash", input: { command } });

describe("Code-Edit erkennen (ADR-0201)", () => {
  it.each([
    [{ name: "edit", input: { path: "/p/src/a.ts" } }],
    [{ name: "Edit", input: { file_path: "apps/pwa/x.tsx" } }],
    [{ name: "write", input: { path: "tool.py", content: "x" } }],
    [{ name: "apply_patch", input: { patch: "*** Begin Patch\n*** Update File: src/a.go\n" } }],
    // K5: ein großer Aufruf kommt nur als gekürzter Text an.
    [{ truncated: true, bytes: 5410, preview: '{"id":"c","name":"write","input":{"path":"/p/src/groß.ts","content":"' }],
    [shell("cat > src/a.py <<'E'\nprint(1)\nE")],
    [shell("cd /p && sed -i 's/a/b/' src/a.ts")],
    [shell("echo x | tee -a run.sh")],
    [shell("python3 - <<'E'\np=pathlib.Path('a.ts');p.write_text('x')\nE")],
    [shell("git apply --index fix.patch")],
    [shell("cd /tmp/probe && cat > /home/u/p/src/a.ts <<'E'\nx\nE")],
    [shell("cd /tmp/probe; cd ~/p && cat > a.py <<'E'\nx\nE")],
    [shell("cd ~/p && sed -i 's/A,/A,\\\\n  B,/' src/a.ts")],
    // BUG-0531: Das `cd` ins Projekt steht am Zeilenanfang.
    [shell("cd /tmp/probe && ls\ncd ~/p && cat > src/a.js <<'E'\nx\nE")],
  ])("ja: %j", (payload) => expect(changesCode(payload)).toBe(true));

  it.each([
    [{ name: "read", input: { path: "/p/src/a.ts" } }],
    [{ name: "edit", input: { path: "/p/PROGRESS.md" } }],
    [{ name: "write", input: { path: "/tmp/probe.py", content: "x" } }],
    [shell("grep -rn foo src/a.ts | head")],
    [shell("npx vitest run a.test.ts > /tmp/log.txt 2>&1")],
    [shell("cat > /tmp/x/probe.sh <<'E'\nls\nE")],
    [shell("git apply --check fix.patch")],
    // Fehlalarme vom 01.01.2027 (P0096): Wegwerf-Ordner mit relativem Ziel und Notizen per Skript.
    [shell("mkdir -p /tmp/probe && cd /tmp/probe && cat > saat.py <<'E'\nprint(1)\nE")],
    [shell("python3 - <<'E'\np=pathlib.Path('docs/PROGRESS.md');p.write_text('x')\nE")],
    [shell("sed -n 1,20p src/a.ts")],
    // BUG-0531: erst eine Wegwerf-Probe schreiben, danach im Projekt nur lesen.
    [shell("cd /tmp/probe && cat > t.cjs <<'E'\nx\nE\necho x; cd ~/p && git show HEAD:a.js")],
    [shell("cd /tmp/probe && mkdir -p a && cd a && cat > t.js <<'E'\nx\nE")],
    [shell("sed -i 's/a/b/' sim/P0001-x.md\npython3 sim/sim_index.py")],
  ])("nein: %j", (payload) => expect(changesCode(payload)).toBe(false));

  it("erkennt den Plan mit und ohne Fettschrift, in beiden Sprachen", () => {
    expect(showsPlan("PLAN\nZiel:      x\nNachweis:  y")).toBe(true);
    expect(showsPlan("- **Ziel:** x\n- **Nachweis:** y")).toBe(true);
    expect(showsPlan("**Goal**: x\n**Proof**: y")).toBe(true);
    expect(showsPlan("Mein Ziel ist klar, der Nachweis folgt.")).toBe(false);
  });
});
