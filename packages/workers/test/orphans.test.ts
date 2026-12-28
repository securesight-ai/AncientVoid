import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { decideOrphans, discoverTmuxServers, listServerWorkers, terminateProcesses, findOrphanedWorkers, DEFAULT_SERVER, type ServerWorkers } from "../src/orphans.ts";
import { decideSessionOrphans, isUnder, liveHubRoots, procReader, readSessionProcesses, stripDeletedSuffix, type ProcReader, type SessionProcess } from "../src/session-processes.ts";

describe("decideOrphans (BUG-0034) — rein", () => {
  const servers: ServerWorkers[] = [
    {
      server: DEFAULT_SERVER,
      sessions: [
        { name: "ancientvoid-live", owner: "a", logDir: "/hub/data/workers" },
        { name: "ancientvoid-gone", owner: "b", logDir: "/tmp/weg/data/workers" },
        { name: "ancientvoid-unmarked", owner: "c", logDir: null },
      ],
    },
    { server: "/tmp/ancientvoid-p7-alt", sessions: [{ name: "ancientvoid-x", owner: "d", logDir: "/tmp/ancientvoid-p7-alt/data/workers" }] },
    { server: "/tmp/ancientvoid-p7-live", sessions: [{ name: "ancientvoid-y", owner: "e", logDir: "/tmp/ancientvoid-p7-live/data/workers" }] },
  ];

  it("killt ganze Wegwerf-Server ohne lebenden Hub, einzeln nur Tote im Standard-Server", () => {
    const live = new Set(["/tmp/ancientvoid-p7-live", "/hub"]);
    const exists = (d: string) => d.startsWith("/hub") || d.startsWith("/tmp/ancientvoid-p7-live") || d.startsWith("/tmp/ancientvoid-p7-alt");
    const d = decideOrphans(servers, live, exists);
    expect(d.killServers).toEqual(["/tmp/ancientvoid-p7-alt"]);
    expect(d.killSessions).toEqual([{ server: DEFAULT_SERVER, name: "ancientvoid-gone" }]);
  });

  it("ohne Marke wird nie geraten — unmarkierte Sessions bleiben", () => {
    const d = decideOrphans(servers, new Set(), () => false);
    expect(d.killSessions.some((s) => s.name === "ancientvoid-unmarked")).toBe(false);
  });

  it("leere Server (nur Socket-Hülle) werden nicht gekillt — kein Nutzen, kein Risiko", () => {
    const d = decideOrphans([{ server: "/tmp/ancientvoid-leer", sessions: [] }], new Set(), () => true);
    expect(d.killServers).toEqual([]);
  });

  it("liveHubRoots liest ANCIENTVOID_CONFIG aus /proc-artigen Umgebungen", () => {
    const roots = liveHubRoots(
      () => "PATH=/usr/bin\0ANCIENTVOID_CONFIG=/tmp/ancientvoid-p7-live/hub.config.json\0",
      [42],
    );
    expect([...roots]).toEqual(["/tmp/ancientvoid-p7-live"]);
    expect([...liveHubRoots(() => "PATH=/usr/bin\0", [42])]).toEqual([]);
  });
});

// ADR-0002-Muster: ohne tmux sichtbar übersprungen.
const hasTmux = spawnSync("tmux", ["-V"]).status === 0;

describe.skipIf(!hasTmux)("discoverTmuxServers + findOrphanedWorkers (BUG-0034) — integration", () => {
  it("findet Socket-Roots und erkennt den eigenen Wegwerf-Server als Waisen", async () => {
    const parent = mkdtempSync(join(tmpdir(), "ancientvoid-orph-parent-"));
    const root = join(parent, "ancientvoid-orph");
    mkdirSync(root, { recursive: true });
    try {
      const { execFileSync } = await import("node:child_process");
      execFileSync("tmux", ["-f", "/dev/null", "new-session", "-d", "-s", "ancientvoid-orphantest", "sleep 5"], {
        env: { ...process.env, TMUX_TMPDIR: root, TMUX: "" },
        stdio: "ignore",
      });
      // T17.5/ADR-0037: the marker columns a marker-based prune reads.
      execFileSync("tmux", ["set-option", "-t", "ancientvoid-orphantest", "@ancientvoid_session", "sess-42"], {
        env: { ...process.env, TMUX_TMPDIR: root, TMUX: "" },
        stdio: "ignore",
      });
      expect(discoverTmuxServers(parent)).toContain(root);
      const listed = await listServerWorkers(root);
      expect(listed.sessions.map((s) => s.name)).toEqual(["ancientvoid-orphantest"]);
      expect(listed.sessions[0]?.sessionId).toBe("sess-42");
      expect(listed.sessions[0]?.cwd).toBeTruthy(); // #{pane_current_path}
      // kein lebender Hub in diesem Root → die ganze Server-Entscheidung
      const found = await findOrphanedWorkers(parent);
      expect(found.killServers).toContain(root);
    } finally {
      const { execFileSync } = await import("node:child_process");
      try {
        execFileSync("tmux", ["-S", join(root, `tmux-${process.getuid!()}`, "default"), "kill-server"], { env: { ...process.env, TMUX: "" }, stdio: "ignore" });
      } catch {
        // schon weg
      }
      rmSync(parent, { recursive: true, force: true });
    }
  }, 15_000);
});

// Attrappe statt tmux: Der Fehlerfall träfe mit echtem tmux den Server des Menschen.
describe.skipIf(process.platform === "win32")("BUG-0500: ein Wegwerf-Server wird nur über seinen Socket angesprochen", () => {
  it("auch wenn sein Ordner inzwischen fehlt", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ancientvoid-orph-shim-"));
    const argv = join(dir, "argv");
    writeFileSync(join(dir, "tmux"), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${argv}'\nexit 1\n`, { mode: 0o755 });
    const path = process.env.PATH;
    process.env.PATH = `${dir}:${path}`;
    try {
      const weg = join(dir, "schon-weg");
      expect((await listServerWorkers(weg)).sessions).toEqual([]);
      expect(readFileSync(argv, "utf8")).toContain(`-S ${join(weg, `tmux-${process.getuid!()}`, "default")} list-sessions`);
    } finally {
      process.env.PATH = path;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("existsSync-Nutzung", () => {
  it("dirExists-Check der Entscheidung ist die Platten-Realität", () => {
    expect(existsSync(tmpdir())).toBe(true);
  });
});

const hasProc = existsSync("/proc/self/cwd");
const ROOT = "/hub";
const ID = "sess-0387";
const WT = `${ROOT}/worktrees/${ID}`;

type Proc = Omit<SessionProcess, "sessionId"> & { sessionId: string | null };

function proc(pid: number, comm: string, cwd: string | null): SessionProcess {
  return { pid, comm, cwd, unit: null, sessionId: ID };
}

function readerFor(procs: Proc[]): ProcReader {
  return {
    pids: () => procs.map((p) => p.pid),
    environ: (pid) => {
      const p = procs.find((x) => x.pid === pid);
      return p?.sessionId ? `PATH=/bin\0ANCIENTVOID_SESSION_ID=${p.sessionId}\0` : "PATH=/bin\0";
    },
    comm: (pid) => procs.find((x) => x.pid === pid)?.comm ?? null,
    cwd: (pid) => procs.find((x) => x.pid === pid)?.cwd ?? null,
    unit: () => null,
  };
}

describe("session-processes (BUG-0387)", () => {
  it("liest nur Prozesse mit Session-Marker", () => {
    const found = readSessionProcesses(readerFor([proc(1, "node", WT), { ...proc(2, "omp", "/home/x"), sessionId: null }, proc(3, "sleep", `${WT} (deleted)`)]));
    expect(found.map((p) => [p.pid, p.sessionId, p.cwd])).toEqual([
      [1, ID, WT],
      [3, ID, `${WT} (deleted)`],
    ]);
  });

  it("stripDeletedSuffix / isUnder: exaktes Präfix auf Pfadsegmenten", () => {
    expect(stripDeletedSuffix(`${WT} (deleted)`)).toBe(WT);
    expect(stripDeletedSuffix(WT)).toBe(WT);
    expect(isUnder(`${WT}/src`, WT)).toBe(true);
    expect(isUnder(WT, WT)).toBe(true);
    expect(isUnder(`${WT}-2/src`, WT)).toBe(false);
  });

  it("Waise: Session gelöscht, cwd im gelöschten Worktree, keine tmux-Session", () => {
    const p = proc(1, "node", `${WT}/src (deleted)`);
    expect(decideSessionOrphans([p], new Set(), new Set([ROOT]), () => false)).toEqual([p]);
  });

  const stays = (p: SessionProcess, tmux = new Set<string>(), live: ReadonlySet<string> = new Set([ROOT]), exists = () => false) =>
    decideSessionOrphans([p], tmux, live, exists);

  it("bleibt: Marker ohne gelöschte Session", () => {
    expect(stays(proc(1, "node", WT), new Set(), new Set([ROOT]), () => true)).toEqual([]);
  });

  it("bleibt: ohne Marker", () => {
    expect(readSessionProcesses(readerFor([{ ...proc(2, "omp", "/home/x/.omp/run/daemon"), sessionId: null }]))).toEqual([]);
  });

  it("bleibt: mit lebender tmux-Session", () => {
    expect(stays(proc(1, "node", WT), new Set([ID]))).toEqual([]);
  });

  it("bleibt: cwd außerhalb des Session-Worktrees (geteilter omp daemon) oder nicht lesbar", () => {
    expect(stays(proc(2, "omp", "/home/x/.omp/run/daemon"))).toEqual([]);
    expect(stays(proc(3, "omp", null))).toEqual([]);
  });

  it("bleibt: kein Hub bekannt — never guess", () => {
    expect(stays(proc(1, "node", WT), new Set(), new Set())).toEqual([]);
  });

  it.skipIf(!hasProc)("echter /proc-Leser: cwd und comm des Testprozesses sind lesbar", () => {
    expect(procReader().cwd(process.pid)).toBe(process.cwd());
    expect(procReader().comm(process.pid)).toBeTruthy();
    expect(procReader().pids()).toContain(process.pid);
  });
});

describe("terminateProcesses (BUG-0387)", () => {
  it("SIGTERM an alle, nach der Karenz SIGKILL nur für Überlebende — strikt nach PID", async () => {
    const signals: [number, string][] = [];
    let alive = new Set([10, 11]);
    const spy = vi.spyOn(process, "kill").mockImplementation((pid, sig) => {
      signals.push([Number(pid), String(sig)]);
      if (sig === "SIGTERM") alive = new Set([11]);
      return true;
    });
    try {
      await terminateProcesses([{ pid: 10 }, { pid: 11 }, { pid: 12 }], (pid) => alive.has(pid), 120);
    } finally {
      spy.mockRestore();
    }
    expect(signals).toEqual([
      [10, "SIGTERM"],
      [11, "SIGTERM"],
      [12, "SIGTERM"],
      [11, "SIGKILL"],
    ]);
  });
});
