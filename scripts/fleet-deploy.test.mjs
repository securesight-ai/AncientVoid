import { afterEach, describe, expect, it } from "vitest";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const dirs = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

describe("Dienstdatei des Hubs (BUG-0072)", () => {
  it("fleet-deploy.sh: ein Neustart oder Absturz des Hubs darf die Worker nicht mitnehmen", () => {
    const unit = read("scripts/fleet-deploy.sh");
    expect(unit).toMatch(/^KillMode=process$/m);
    expect(unit).toMatch(/^Restart=always$/m);
  });

  it("das Runbook zeigt dieselbe Dienstdatei", () => {
    const doc = read("docs/operations-runbook.md");
    expect(doc).toMatch(/^KillMode=process$/m);
    expect(doc).toMatch(/^Restart=always$/m);
  });
});

describe("Desktop-Starter (BUG-0073)", () => {
  const launcher = read("scripts/ancientvoid-hub-app");

  it("startet über systemd, wenn die Dienstdatei da ist, statt einen zweiten Hub neben dem Dienst zu starten", () => {
    expect(launcher).toMatch(/systemctl --user start ancientvoid-hub\.service/);
    expect(launcher).toMatch(/systemctl --user cat ancientvoid-hub\.service/);
  });

  it("ein eigener Hub-Prozess nur als Rückfall ohne Dienstdatei", () => {
    const before = launcher.slice(0, launcher.indexOf("setsid"));
    expect(before).toMatch(/systemctl --user cat ancientvoid-hub\.service/);
  });
});

describe("Heredoc der Dienstdatei", () => {
  it("enthält keine Backticks und kein $(…) außer dem Node-Pfad: im unquoted Heredoc würden sie ausgeführt", () => {
    const m = /cat > "\$HOME\/\.config\/systemd\/user\/ancientvoid-hub\.service" <<UNIT\n([\s\S]*?)\nUNIT\n/.exec(read("scripts/fleet-deploy.sh"));
    expect(m).not.toBeNull();
    const body = m[1].replace("$(command -v node)", "").replaceAll("$host_id", "").replaceAll("$HOME", "");
    expect(body).not.toMatch(/`/);
    expect(body).not.toMatch(/\$\(/);
  });
});

/** fleet-deploy.sh gegen einen nachgebauten Ziel-Rechner: nur der Config-Schritt läuft echt, mit HOME in einem
 * Temp-Ordner; ssh, systemctl und curl sind No-ops, damit kein echter Rechner und kein echter Dienst berührt wird.
 * `existingConfig` legt eine schon vorhandene hub.config.json an, bevor das Skript läuft. */
function deploy(args, existingConfig) {
  const home = mkdtempSync(join(tmpdir(), "av-fleet-home-"));
  const repo = mkdtempSync(join(tmpdir(), "av-fleet-repo-"));
  dirs.push(home, repo);
  for (const dir of ["scripts", "apps/pwa/dist", "bin"]) mkdirSync(join(repo, dir), { recursive: true });
  copyFileSync(join(root, "scripts/fleet-deploy.sh"), join(repo, "scripts/fleet-deploy.sh"));
  writeFileSync(join(repo, "apps/pwa/dist/index.html"), "<!doctype html>");
  writeFileSync(join(repo, "stand.txt"), "committeter Stand");
  writeFileSync(join(repo, "bin/ssh"), '#!/bin/sh\nif [ "$2" = bash ]; then shift; exec env HOME="$FAKE_HOME" "$@"; fi\ncat >/dev/null\n');
  for (const cmd of ["systemctl", "curl"]) writeFileSync(join(repo, "bin", cmd), "#!/bin/sh\nexit 0\n");
  for (const cmd of ["ssh", "systemctl", "curl"]) chmodSync(join(repo, "bin", cmd), 0o755);
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["add", "stand.txt", "scripts", "apps"], { cwd: repo });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.org", "commit", "-q", "-m", "stand"], { cwd: repo });
  const project = join(home, "projekte");
  if (existingConfig) {
    mkdirSync(join(home, ".config/ancientvoid"), { recursive: true });
    writeFileSync(join(home, ".config/ancientvoid/hub.config.json"), JSON.stringify(existingConfig));
  }
  const result = spawnSync("bash", ["scripts/fleet-deploy.sh", ...args, "ziel@rechner", "hive", "192.0.2.7", project], {
    cwd: repo, encoding: "utf8", timeout: 20_000,
    env: { ...process.env, PATH: `${join(repo, "bin")}:${process.env.PATH}`, FAKE_HOME: home },
  });
  const config = join(home, ".config/ancientvoid/hub.config.json");
  const unit = join(home, ".config/systemd/user/ancientvoid-hub.service");
  return { result, config: existsSync(config) ? JSON.parse(readFileSync(config, "utf8")) : undefined, unit };
}

/** ADR-0150: ein Rechner lässt sich wahlweise über die Tailnet-IP oder die NetBird-IP aufnehmen. */
describe("Netz des Flotten-Rechners (ADR-0150)", () => {
  it("ohne Angabe bindet der Hub die Tailnet-IP — wie bisher", () => {
    const { result, config, unit } = deploy([]);
    expect(result.status, result.stderr).toBe(0);
    expect(config).toMatchObject({ hostId: "hive", server: { host: "192.0.2.7", port: 7373 } });
    expect(readFileSync(unit, "utf8")).toContain("Description=AncientVoid hub (hive)");
    expect(result.stdout).not.toMatch(/NetBird/);
  });

  it("--netz=netbird bindet die NetBird-IP, die Argumente rutschen nicht, und die Ausgabe nennt den HTTPS-Schritt für die PWA", () => {
    const { result, config } = deploy(["--netz=netbird"]);
    expect(result.status, result.stderr).toBe(0);
    expect(config).toMatchObject({ hostId: "hive", server: { host: "192.0.2.7", port: 7373 } });
    expect(config.projectRoots).toHaveLength(1);
    expect(result.stdout).toMatch(/docs\/zugang-netbird\.md/);
  });

  it("--netz=netbird bei vorhandener Config: der Hinweis nennt server.host, die Config bleibt unverändert", () => {
    const { result, config } = deploy(["--netz=netbird"], { hostId: "hive", server: { host: "192.0.2.8", port: 7373 } });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/server\.host/);
    expect(config.server.host).toBe("192.0.2.8");
  });
  it("ein unbekanntes Netz wird abgelehnt, bevor ein Rechner angesprochen wird", () => {
    const { result, config } = deploy(["--netz=wireguard"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/netz/);
    expect(config).toBeUndefined();
  });
});
