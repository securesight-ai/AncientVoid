import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { builtAtFor } from "./build-time.ts";

/** Identitaet des Buendels einmal beim Laden der Konfiguration — version.json fuer den
 * Server und `__BUILD_SHA__` fuer die App muessen dieselbe Antwort meinen, sonst ist ein
 * „welcher Stand laeuft auf dem Geraet?“-Vergleich wertlos. */
function gitIdentity(): { sha: string | null; dirty: boolean | null } {
  try {
    const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    // `git status` meldet reine Austauschungen der Zeilenenden (Windows-CRLF) als
    // „geändert“ — das würde einen sauberen Bau als verschmutzt ausweisen. Gezählt wird
    // deshalb der echte Inhalt, ohne Zeilenenden.
    let dirty = false;
    try {
      execFileSync("git", ["diff", "--quiet", "--ignore-cr-at-eol", "HEAD"], { stdio: ["ignore", "ignore", "ignore"] });
    } catch {
      dirty = true; // `git diff --quiet` endet nicht Null, wenn sich Inhalt unterscheidet
    }
    return { sha, dirty };
  } catch {
    /* Source-Archiven melden ehrlich unbekannte Revision. */
    return { sha: null, dirty: null };
  }
}

const identity = gitIdentity();

/** Commit-Datum (committer, ISO) des Bau-Stands — Quelle des reproduzierbaren Zeitstempels (T116.4). */
function commitDate(): string | null {
  try {
    return execFileSync("git", ["show", "-s", "--format=%cI", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
}
const builtAt = builtAtFor({ sourceDateEpoch: process.env.SOURCE_DATE_EPOCH, commitDate: commitDate(), dirty: identity.dirty, now: new Date() });

/** EPIC-P109: `vite build --mode demo` baut das Demo-Bündel aus `demo.html` (Einstieg
 * `src/app/demo-main.ts`) — relative Pfade, damit es unter jedem Unterpfad läuft
 * (Echoes: `/play/app/ancientvoid/`), ohne Service Worker. */
const demoBuild = {
  name: "demo-build",
  apply: (_: unknown, env: { mode: string }) => env.mode === "demo",
  writeBundle(opts: { dir?: string }) {
    if (!opts.dir) return;
    rmSync(join(opts.dir, "sw.js"), { force: true });
    renameSync(join(opts.dir, "demo.html"), join(opts.dir, "index.html"));
    // T109.6: was gebaut wurde, mit Hash je Datei — Echoes importiert gepinnt und prüft nach.
    const dir = opts.dir;
    const files: Record<string, string> = {};
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else files[relative(dir, p).split("\\").join("/")] = createHash("sha256").update(readFileSync(p)).digest("hex");
      }
    };
    walk(dir);
    const manifest = { name: "ancientvoid-pwa-demo", tourProtocol: 1, commit: identity.sha, dirty: identity.dirty, builtAt, files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) };
    writeFileSync(join(dir, "demo-manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`);
  },
};

export default defineConfig(({ mode }) => ({
  // Die App traegt ihren eigenen Build-Stempel: nur so ist von aussen (Hub-Protokoll)
  // entscheidbar, welches Buendel auf einem Geraet wirklich laeuft — ein Cache auf dem
  // Geraet kann aelter sein als alles, was der Server ausliefert.
  define: { __BUILD_SHA__: JSON.stringify(identity.sha ?? "unbekannt") },
  ...(mode === "demo" ? { base: "./" } : {}),
  plugins: [preact(), demoBuild, {
    name: "deployment-identity",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ sha: identity.sha, dirty: identity.dirty, builtAt }) });
    },
  }],
  server: {
    proxy: {
      "/api": {
        target: process.env.ANCIENTVOID_PROXY ?? "http://127.0.0.1:7373",
        ws: true,
      },
    },
  },
  build: mode === "demo"
    ? { outDir: "dist-demo", emptyOutDir: true, rollupOptions: { input: resolve(import.meta.dirname, "demo.html") } }
    : { outDir: "dist" },
}));
