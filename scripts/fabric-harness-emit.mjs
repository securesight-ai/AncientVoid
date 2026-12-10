#!/usr/bin/env node
// EPIC-P96 T96.13b / REPAIR-3: Factory-Harness-Emission (Referenz-CLI).
// Schreibt Capture/Checkpoint/Provenance/Oracle/Learning unter
// `.factory/evidence/fabric/<attemptId>/`. Hub liest nur (ADR-0143).
// Aufruf: node scripts/fabric-harness-emit.mjs --root <projekt> --request <json>
//         node scripts/fabric-harness-emit.mjs --root <projekt> < request.json
// Exit 0 ok / 1 Ablehnung / 2 Fehler. stdout = Bundle-JSON.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  readFactoryHarnessFiles,
  writeFactoryHarnessFiles,
} from "../apps/hub/src/features/fabric/infrastructure/harness-emission-fs.ts";

function usage(code = 2) {
  console.error(
    "usage: fabric-harness-emit --root <project> (--request <file.json> | stdin) [--read <attemptId>]",
  );
  process.exit(code);
}

function parseArgs(argv) {
  const out = { root: null, request: null, read: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") out.root = argv[++i] ?? null;
    else if (a === "--request") out.request = argv[++i] ?? null;
    else if (a === "--read") out.read = argv[++i] ?? null;
    else if (a === "--help" || a === "-h") usage(0);
    else usage(2);
  }
  return out;
}

function loadRequest(pathOrNull) {
  if (pathOrNull) return JSON.parse(readFileSync(pathOrNull, "utf8"));
  const text = readFileSync(0, "utf8");
  if (!text.trim()) {
    console.error("request JSON fehlt (stdin leer)");
    process.exit(2);
  }
  return JSON.parse(text);
}

export async function emitFromRequest(projectRoot, request) {
  return writeFactoryHarnessFiles({
    projectRoot: resolve(projectRoot),
    ...request,
  });
}

export async function readAttempt(projectRoot, attemptId) {
  return readFactoryHarnessFiles(resolve(projectRoot), attemptId);
}

async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (!args.root) usage(2);

  if (args.read) {
    const read = await readAttempt(args.root, args.read);
    if (!read.ok) {
      console.error(JSON.stringify({ ok: false, code: read.code, detail: read.detail }));
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, bundle: read.bundle, digests: read.digests }, null, 2));
    return;
  }

  const request = loadRequest(args.request);
  const result = await emitFromRequest(args.root, request);
  if (!result.ok) {
    console.error(JSON.stringify({ ok: false, verdict: result.verdict }));
    process.exit(1);
  }
  console.log(
    JSON.stringify(
      { ok: true, bundle: result.bundle, written: result.written, verdict: result.verdict },
      null,
      2,
    ),
  );
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  });
}
