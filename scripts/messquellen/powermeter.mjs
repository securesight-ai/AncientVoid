#!/usr/bin/env node
/**
 * ADR-0186: Brücke von powermeter (github.com/KaiFelixBennett/powermeter) nach `ancientvoid.messwerte/1`.
 * Liest nur `report --json` und `export --since`; der powermeter-Logger misst weiter selbst.
 *
 *   node powermeter.mjs [--data <ordner>] [-- <powermeter-Aufruf …>]
 *   node powermeter.mjs --ssh <user@host> [--identity <schluessel>] [--data <ordner>] [-- <powermeter-Aufruf …>]
 *
 * Mit `--ssh` laufen die zwei Lese-Kommandos auf dem anderen Rechner (kein PTY, keine Weiterleitung,
 * BatchMode), geparst wird hier — dort braucht es kein Node. Der Zwangs-Befehl (`command=` in
 * authorized_keys) erlaubt nur `report --json` und `export --since "JJJJ-MM-TT hh:mm"`.
 */
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

/** Der Logger schreibt je Minute eine Zeile; älter gilt als nicht mehr gemessen. */
const FRESH_MIN = 5;
/** Zeitgrenze je Kommando (ssh bekommt davon 8 s für den Verbindungsaufbau). */
const TIMEOUT_MS = 15_000;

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

/** Nur ein Wert mit Leerzeichen (der Zeitpunkt) braucht Anführungszeichen; dort stehen nie welche. */
export function remoteQuote(part) {
  return /[\s"]/.test(part) ? `"${part.replace(/"/g, '\\"')}"` : part;
}

/** Fester Aufruf: ohne PTY, ohne Rückfragen, 8 s für den Verbindungsaufbau; der Schlüssel nur aus der Datei. */
export function sshArguments({ target, identity, remote }) {
  return [
    "-T",
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=8",
    "-o",
    "LogLevel=ERROR",
    ...(identity ? ["-i", identity, "-o", "IdentitiesOnly=yes", "-o", "IdentityAgent=none"] : []),
    "--",
    target,
    remote,
  ];
}

/** Eine Ausführung: stdout, sonst ein Fehler mit der letzten Zeile von stderr oder der Zeitgrenze. */
async function run(program, args, timeoutMs) {
  try {
    return (await promisify(execFile)(program, args, { timeout: timeoutMs, maxBuffer: 4_194_304 })).stdout;
  } catch (err) {
    if (err.killed) throw new Error("Zeitgrenze überschritten", { cause: err });
    throw new Error(String(err.stderr || err.message).trim().split("\n").at(-1), { cause: err });
  }
}

/** Die zwei Lese-Kommandos über ssh; geparst wird hier. Ein Fehler von ssh, eine leere Ausgabe oder die Zeitgrenze wirft. */
export async function fetchOverSsh({ program = "powermeter", prefix = [], data = [], target, identity, since, sshProgram = "ssh", timeoutMs = TIMEOUT_MS }) {
  const call = async (parts) => {
    const remote = [program, ...prefix, ...data, ...parts].map(remoteQuote).join(" ");
    const stdout = await run(sshProgram, sshArguments({ target, identity, remote }), timeoutMs);
    if (!stdout.trim()) throw new Error(`ssh ${target}: leere Ausgabe für ${remote}`);
    return stdout;
  };
  const [report, csv] = await Promise.all([call(["report", "--json"]), call(["export", "--since", since])]);
  return { report: JSON.parse(report), csv };
}

async function main(argv) {
  const split = argv.indexOf("--");
  const options = split < 0 ? argv : argv.slice(0, split);
  const [program = "powermeter", ...prefix] = split < 0 ? [] : argv.slice(split + 1);
  const option = (name) => (options.includes(name) ? options[options.indexOf(name) + 1] : undefined);
  const data = option("--data") ? ["--data", option("--data")] : [];
  const since = localMinute(new Date(Date.now() - FRESH_MIN * 60_000));
  const target = option("--ssh");
  let report;
  let csv;
  if (target) {
    ({ report, csv } = await fetchOverSsh({ program, prefix, data, target, identity: option("--identity"), since }));
  } else {
    const call = (parts) => run(program, [...prefix, ...data, ...parts], TIMEOUT_MS);
    [report, csv] = await Promise.all([call(["report", "--json"]), call(["export", "--since", since])]);
    report = JSON.parse(report);
  }
  process.stdout.write(JSON.stringify(toReadings(report, csv)));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((err) => {
    process.stderr.write(`powermeter: ${String(err.stderr || err.message).trim().split("\n").at(-1)}\n`);
    process.exit(1);
  });
}
