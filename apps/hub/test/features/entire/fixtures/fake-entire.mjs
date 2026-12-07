#!/usr/bin/env node
// Attrappe der Entire-CLI: antwortet je Unterbefehl aus `$FAKE_ENTIRE_DIR/scenario.json`.
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const dir = process.env.FAKE_ENTIRE_DIR;
const args = process.argv.slice(2);
appendFileSync(join(dir, "calls.jsonl"), `${JSON.stringify({ args, cwd: process.cwd() })}\n`);
const scenario = JSON.parse(readFileSync(join(dir, "scenario.json"), "utf8"));
const command = `${args[0]} ${args[1]}`;
const step = scenario[`${command} ${args[2]}`] ?? scenario[command] ?? { stderr: `Attrappe kennt „${command}“ nicht`, exit: 2 };
const here = dirname(fileURLToPath(import.meta.url));
if (step.sleepMs) await sleep(step.sleepMs);
if (step.errFile) process.stderr.write(readFileSync(join(here, step.errFile), "utf8"));
if (step.stderr) process.stderr.write(step.stderr);
if (step.file) process.stdout.write(readFileSync(join(here, step.file), "utf8"));
if (step.stdout) process.stdout.write(step.stdout);
process.exitCode = step.exit ?? 0;
