#!/usr/bin/env node
/**
 * ADR-0186: Brücke von powermeter (github.com/KaiFelixBennett/powermeter) nach `ancientvoid.messwerte/1`.
 * Liest nur `report --json` und `export --since`; der powermeter-Logger misst weiter selbst.
 *
 *   node powermeter.mjs [--data <ordner>] [-- <powermeter-Aufruf …>]
 */
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

/** Der Logger schreibt je Minute eine Zeile; älter gilt als nicht mehr gemessen. */
const FRESH_MIN = 5;

export function localMinute(date) {
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** `zeit,geraet,quelle,sekunden,watt`: je Gerät und Quelle die jüngste Zeile. */
export function latestRows(csv) {
  const latest = new Map();
  for (const line of csv.split(/\r?\n/).slice(1)) {
    const [time, device, source, , watts, ...rest] = line.split(",");
    if (watts === undefined || rest.length > 0 || !Number.isFinite(Number(watts))) continue;
    const key = `${device}:${source}`;
    if (!latest.has(key) || latest.get(key).time <= time) latest.set(key, { time, device, source, watts: Number(watts) });
  }
  return [...latest.values()];
}

export function toReadings(report, csv) {
  const rows = latestRows(csv);
  const points = [];
  const add = (key, device, label, unit, value, reason) =>
    points.push({ key, device: device.slice(0, 120), label: label.slice(0, 120), unit, value, ...(reason ? { reason } : {}) });
  // Ohne Messzeit heute ist 0 kein Messwert (ADR-0023).
  const today = (value) => (report.std_tag > 0 ? value : null);
  const unmeasured = report.std_tag > 0 ? undefined : "heute noch keine Messung";
  add("cost_today", "powermeter", "Kosten heute", "EUR", today(report.kosten_tag), unmeasured);
  add("price", "powermeter", "Arbeitspreis (Mittel)", "ct/kWh", report.ct_kwh);
  for (const [id, device] of Object.entries(report.je_geraet)) {
    add(`${id}:wh_today`, `powermeter ${id}`, "Heute an der Steckdose (hochgerechnet)", "Wh", today(device.wh_tag), unmeasured);
    const fresh = rows.filter((r) => r.device === id);
    if (fresh.length === 0) add(`${id}:watts`, `powermeter ${id}`, "Leistung jetzt", "W", null, `keine Messung in den letzten ${FRESH_MIN} Minuten`);
    for (const r of fresh) add(`${id}:${r.source}:watts`, `powermeter ${id}`, `${r.source} (Bauteil)`, "W", r.watts);
  }
  return { format: "ancientvoid.messwerte/1", points: points.slice(0, 200) };
}

async function main(argv) {
  const split = argv.indexOf("--");
  const options = split < 0 ? argv : argv.slice(0, split);
  const [command = "powermeter", ...prefix] = split < 0 ? [] : argv.slice(split + 1);
  const data = options[0] === "--data" && options[1] ? ["--data", options[1]] : [];
  const run = async (...args) => (await promisify(execFile)(command, [...prefix, ...data, ...args], { timeout: 15_000, maxBuffer: 4_194_304 })).stdout;
  const since = localMinute(new Date(Date.now() - FRESH_MIN * 60_000));
  const [report, csv] = await Promise.all([run("report", "--json"), run("export", "--since", since)]);
  process.stdout.write(JSON.stringify(toReadings(JSON.parse(report), csv)));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((err) => {
    process.stderr.write(`powermeter: ${String(err.stderr || err.message).trim().split("\n").at(-1)}\n`);
    process.exit(1);
  });
}
