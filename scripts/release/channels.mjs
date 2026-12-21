#!/usr/bin/env node
// EPIC-P116 T116.11/T116.12 — Kanäle `preview`, `beta`, `stable` als Zeiger auf Tag und Digest.
// Zustand: `channels.json` auf dem Zweig `release-channels` (nur Anfügen, kein Force-Push). Jede Änderung ist ein Commit,
// der Verlauf steht im Zustand selbst; ein Rollback ist ein neuer Eintrag, der auf den vorigen Stand zeigt — ohne Neubau.
//
//   node scripts/release/channels.mjs show
//   node scripts/release/channels.mjs set <preview|beta|stable> --tag T --manifest manifest.json [--compat compat.json] [--reason R] [--apply]
//   node scripts/release/channels.mjs rollback <channel> --reason R [--backup <Angabe>] [--apply]
//
// Regeln: preview braucht nichts; beta braucht Tag `vX.Y.Z-rc.N` und eine grüne Verträglichkeitsprüfung; stable braucht Tag `vX.Y.Z`,
// grüne Verträglichkeitsprüfung und denselben Digest, der schon als `beta` lief (einmal bauen, befördern, nicht neu bauen).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const CHANNELS = ["preview", "beta", "stable"];
export const BRANCH = "release-channels";
const HEX40 = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;

export const emptyState = () => ({ schemaVersion: 1, channels: Object.fromEntries(CHANNELS.map((c) => [c, { current: null, history: [] }])) });

/** Eintrag aus dem Build-Manifest (artifact.mjs) und der Manifest-Datei-Prüfsumme. */
export function entryFromManifest(manifestText, { tag, at, by, reason }) {
  const m = JSON.parse(manifestText);
  return { tag, sha: m.sha, version: m.version, manifestSha256: createHash("sha256").update(manifestText).digest("hex"), dbSchemaSha256: m.contracts?.dbSchemaSha256 ?? null, at, by, reason };
}

/** Setzt einen Kanalzeiger. Reine Funktion: gibt einen neuen Zustand zurück oder wirft mit Begründung. */
export function setChannel(state, channel, entry, { compat = null } = {}) {
  if (!CHANNELS.includes(channel)) throw new Error(`Unbekannter Kanal „${channel}“ (preview|beta|stable)`);
  if (!HEX40.test(entry.sha ?? "")) throw new Error("Eintrag ohne gültigen Commit (40 Hex)");
  if (!HEX64.test(entry.manifestSha256 ?? "")) throw new Error("Eintrag ohne gültigen Manifest-Digest (64 Hex)");
  if (!entry.reason) throw new Error("Eintrag ohne Grund");
  const slot = state.channels[channel];
  if (channel === "preview" && !/^[a-z0-9.-]+@[0-9a-f]{12}$/.test(entry.tag)) throw new Error(`preview-Tag muss <zweig>@<sha12> sein (main@…, release-1.0@…), nicht „${entry.tag}“`);
  if (channel === "beta" && !/^v\d+\.\d+\.\d+-rc\.\d+$/.test(entry.tag)) throw new Error(`beta braucht einen Kandidaten-Tag vX.Y.Z-rc.N, nicht „${entry.tag}“`);
  if (channel === "stable" && !/^v\d+\.\d+\.\d+$/.test(entry.tag)) throw new Error(`stable braucht einen Freigabe-Tag vX.Y.Z, nicht „${entry.tag}“`);
  if (channel !== "preview") {
    if (!compat?.ok) throw new Error(`Verträglichkeitsprüfung nicht grün — kein Zeigerwechsel (${(compat?.problems ?? ["keine Prüfung übergeben"]).join("; ")})`);
    if (compat.unverified?.length && !compat.accepted?.length) throw new Error(`Nicht geprüft: ${compat.unverified.join(", ")} — ausdrücklich annehmen oder prüfen`);
  }
  if (channel === "stable") {
    const rc = state.channels.beta.history.find((h) => !h.rollback && h.tag.startsWith(`${entry.tag}-rc.`) && h.manifestSha256 === entry.manifestSha256);
    if (!rc) throw new Error(`stable ${entry.tag}: derselbe Digest lief noch nicht als ${entry.tag}-rc.N in beta — erst befördern, nie neu bauen`);
  }
  if (slot.current?.manifestSha256 === entry.manifestSha256 && slot.current.tag === entry.tag) return state; // idempotent
  const next = JSON.parse(JSON.stringify(state));
  next.channels[channel].current = entry;
  next.channels[channel].history.push(entry);
  return next;
}

/** Zeiger auf den vorigen Stand zurück — ohne Neubau. Ändert sich das DB-Schema, braucht es die Backup-Angabe (AC-P116-12). */
export function rollback(state, channel, { reason, at, by, backup = null }) {
  if (!CHANNELS.includes(channel)) throw new Error(`Unbekannter Kanal „${channel}“`);
  if (!reason) throw new Error("Rollback ohne Grund");
  const h = state.channels[channel].history;
  const cur = state.channels[channel].current;
  const before = h.slice(0, -1).filter((e) => !e.rollback).at(-1) ?? null;
  if (!cur || !before) throw new Error(`Kanal ${channel} hat keinen früheren Stand, auf den er zurück kann`);
  const dbChanged = cur.dbSchemaSha256 !== before.dbSchemaSha256;
  if (dbChanged && !backup) throw new Error(`Rollback ${cur.tag} → ${before.tag}: das DB-Schema unterscheidet sich, die Datenbank migriert nur vorwärts — ohne --backup <Angabe> (Sicherung aus dem Runbook) kein Rollback`);
  const entry = { ...before, at, by, reason, rollback: true, rolledBackFrom: cur.tag, backup };
  const next = JSON.parse(JSON.stringify(state));
  next.channels[channel].current = entry;
  next.channels[channel].history.push(entry);
  return next;
}

// ---- IO: Zustand auf dem Zweig `release-channels`, Commit ohne Force ----
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });

function openState(remote) {
  const dir = mkdtempSync(join(tmpdir(), "av-channels-"));
  try { run("git", ["clone", "--quiet", "--branch", BRANCH, "--single-branch", remote, dir]); } catch {
    run("git", ["init", "--quiet", "--initial-branch", BRANCH, dir]);
    run("git", ["-C", dir, "remote", "add", "origin", remote]);
  }
  let state;
  try { state = JSON.parse(readFileSync(join(dir, "channels.json"), "utf8")); } catch { state = emptyState(); }
  return { dir, state };
}

function saveState({ dir, state }, message) {
  writeFileSync(join(dir, "channels.json"), JSON.stringify(state, null, 2) + "\n");
  mkdirSync(dir, { recursive: true });
  run("git", ["-C", dir, "add", "channels.json"]);
  run("git", ["-C", dir, "-c", `user.name=${process.env.GIT_AUTHOR_NAME ?? "release-channels"}`, "-c", `user.email=${process.env.GIT_AUTHOR_EMAIL ?? "release-channels@users.noreply.github.com"}`, "commit", "--quiet", "-m", message]);
  run("git", ["-C", dir, "push", "--quiet", "origin", `HEAD:refs/heads/${BRANCH}`]); // nie --force
}

function main() {
  const [cmd, a1, ...rest] = process.argv.slice(2);
  const args = [a1, ...rest];
  const flag = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const remote = process.env.RELEASE_CHANNELS_REMOTE ?? run("git", ["remote", "get-url", "origin"]).trim();
  const by = process.env.RELEASE_ACTOR ?? process.env.GITHUB_ACTOR ?? "lokal";
  const at = new Date().toISOString();
  const ctx = openState(remote);
  try {
    if (cmd === "show") { console.log(JSON.stringify(Object.fromEntries(CHANNELS.map((c) => [c, ctx.state.channels[c].current])), null, 2)); return; }
    if (cmd === "set") {
      const manifest = readFileSync(flag("--manifest"), "utf8");
      const compatDoc = flag("--compat") ? JSON.parse(readFileSync(flag("--compat"), "utf8")) : null;
      const compat = compatDoc ? (compatDoc.result ?? compatDoc) : null; // compat.json trägt den Befund unter `result`
      const entry = entryFromManifest(manifest, { tag: flag("--tag"), at, by, reason: flag("--reason") ?? "Befoerderung" });
      const before = ctx.state;
      ctx.state = setChannel(ctx.state, a1, entry, { compat });
      console.log(`${a1} → ${entry.tag} (${entry.sha.slice(0, 12)}, Manifest ${entry.manifestSha256.slice(0, 12)})`);
      if (ctx.state === before) console.log("Unverändert — der Kanal zeigt schon dorthin.");
      else if (args.includes("--apply")) saveState(ctx, `${a1}: ${entry.tag} — ${entry.reason}`);
      else console.log("Trockenlauf — mit --apply schreiben.");
      return;
    }
    if (cmd === "rollback") {
      ctx.state = rollback(ctx.state, a1, { reason: flag("--reason"), at, by, backup: flag("--backup") ?? null });
      const cur = ctx.state.channels[a1].current;
      console.log(`${a1} zurück auf ${cur.tag} (${cur.sha.slice(0, 12)}) von ${cur.rolledBackFrom}`);
      if (args.includes("--apply")) saveState(ctx, `${a1}: Rollback auf ${cur.tag} — ${cur.reason}`);
      else console.log("Trockenlauf — mit --apply schreiben.");
      return;
    }
    console.error("Aufruf: channels.mjs show | set <kanal> --tag T --manifest F [--compat F] [--reason R] [--apply] | rollback <kanal> --reason R [--backup B] [--apply]");
    process.exit(2);
  } finally { rmSync(ctx.dir, { recursive: true, force: true }); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (e) { console.error(`release:channels: ${e.message}`); process.exit(1); }
}
