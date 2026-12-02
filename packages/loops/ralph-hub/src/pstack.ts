import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

/**
 * EPIC-P91 T91.5/T91.6 (ADR-0129 §7): pstack nur als Loop-Profil — gepinnte
 * Claude-Code-Kopie im Run-Verzeichnis, nie in `.claude/skills/` oder der
 * Nutzer-Config. Pin: Analyse 29.11.2026; Upstream ist weitergegangen.
 */
export const PSTACK_PROFILE = "pstack";
export const PSTACK_VERSION = "0.15.49";
export const PSTACK_REVISION = "4d5593ed7f5d978ab643800443aad3d8c131d289";
export const PSTACK_BLOCKED_PLAYBOOKS = ["autopilot-full", "autopilot-stack", "shipping", "babysit", "autonomous-run"] as const;
/** Claude Code ab v2.1.280: Session-Plugin ohne Nutzer-Config (ADR-0129 §7). */
export const CLAUDE_PLUGIN_DIRS_ENV = "CLAUDE_CODE_PLUGIN_DIRS";

export const pstackFingerprint = (): string => `pstack@${PSTACK_VERSION}+${PSTACK_REVISION}`;

export type PstackReady = { dest: string; fingerprint: string };
export type PstackMissing = { error: string };
export type PstackLoad = PstackReady | PstackMissing;

/** `"none"` / leer = Repo-Skills; nur `pstack` ist das Profil. Unbekanntes fail loud. */
export function parseProfile(value: string | undefined): typeof PSTACK_PROFILE | null {
  const raw = value?.trim() ?? "";
  if (!raw || raw === "none") return null;
  if (raw === PSTACK_PROFILE) return PSTACK_PROFILE;
  throw new Error(`Profil „${raw}“ gibt es nicht (none oder pstack)`);
}

const manifestAt = (dir: string): string | null => {
  for (const name of [".claude-plugin/plugin.json", "plugin.json"]) {
    const file = join(dir, name);
    if (existsSync(file)) return file;
  }
  return null;
};

/** Liest name/version; Cursor-Bäume (`.cursor-plugin/`) sind kein Ladeweg. */
export function readPluginManifest(dir: string): { name: string; version: string } | { error: string } {
  if (existsSync(join(dir, ".cursor-plugin", "plugin.json")) && !existsSync(join(dir, ".claude-plugin", "plugin.json"))) {
    return { error: "pstackDir muss der Claude-Code-Harness-Baum sein (harness/pstack mit .claude-plugin/), nicht der Cursor-Quellbaum" };
  }
  const file = manifestAt(dir);
  if (!file) return { error: "pstack-Plugin fehlt: .claude-plugin/plugin.json nicht gefunden" };
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { error: "plugin.json ist kein Objekt" };
    const name = (parsed as { name?: unknown }).name;
    const version = (parsed as { version?: unknown }).version;
    if (typeof name !== "string" || typeof version !== "string") return { error: "plugin.json ohne name/version" };
    return { name, version };
  } catch (err) {
    return { error: `plugin.json unlesbar (${err instanceof Error ? err.message.split("\n")[0] : "Fehler"})` };
  }
}

/**
 * Kopiert den Pin in `dest` (Run-Verzeichnis). Quelle bleibt unberührt;
 * eine vorhandene Kopie wird ersetzt, damit der Pin nach einem Resume gilt.
 */
export function materializePstack(sourceDir: string, dest: string): PstackLoad {
  if (!sourceDir.trim()) return { error: `pstack-Plugin fehlt (pstackDir in der Loop-Config, Pin ${PSTACK_VERSION})` };
  if (!existsSync(sourceDir)) return { error: `pstack-Plugin fehlt unter ${sourceDir} (Pin ${PSTACK_VERSION})` };
  const manifest = readPluginManifest(sourceDir);
  if ("error" in manifest) return manifest;
  if (manifest.name !== PSTACK_PROFILE) return { error: `pstack-Pin drift: erwartet name ${PSTACK_PROFILE}, gefunden ${manifest.name}` };
  if (manifest.version !== PSTACK_VERSION) return { error: `pstack-Pin drift: erwartet ${PSTACK_VERSION}, gefunden ${manifest.version}` };
  mkdirSync(dest, { recursive: true });
  rmSync(dest, { recursive: true, force: true });
  cpSync(sourceDir, dest, { recursive: true });
  writeFileSync(join(dest, ".pstack-revision"), `${PSTACK_REVISION}\n`);
  return { dest, fingerprint: pstackFingerprint() };
}

/** `--plugin-dir` nur an `claude`; andere CLIs sehen denselben Baum über die Env. */
export function withPluginDir(argv: string[], dest: string | undefined): string[] {
  if (!dest || argv.length === 0) return argv;
  const bin = basename(argv[0] ?? "");
  if (bin !== "claude" && bin !== "claude.exe") return argv;
  if (argv.includes("--plugin-dir")) return argv;
  return [argv[0]!, "--plugin-dir", dest, ...argv.slice(1)];
}

export function pluginEnv(dest: string | undefined): Record<string, string> {
  return dest ? { [CLAUDE_PLUGIN_DIRS_ENV]: dest } : {};
}

/** Prompt-Zusatz: poteto-mode ja, Sperrliste, kein Schreiben in die Nutzer-Config. */
export function pstackPromptBlock(dest: string): string {
  const blocked = PSTACK_BLOCKED_PLAYBOOKS.join(", ");
  return [
    "",
    `Profil pstack (Pin ${PSTACK_VERSION}, Fingerprint ${pstackFingerprint()}): Plugin unter ${dest}.`,
    "Nutze /pstack:poteto-mode bzw. lies skills/poteto-mode/SKILL.md.",
    `Gesperrte Playbooks (zweite Schleife oder zweiter Merge — Ralph und der Hub bleiben zuständig): ${blocked}. Nicht ausführen.`,
    "Cursor-only-Schritte (Bugbot, Cursor-Automationen, Cloud-Agenten) laut überspringen: eine Zeile „Skipped in Claude Code: …“, dann weiter.",
    "setup-pstack und Schreiben nach ~/.claude/ oder ~/.cursor/ sind im Loop verboten. .claude/skills/ des Repos nicht anfassen.",
  ].join("\n");
}
