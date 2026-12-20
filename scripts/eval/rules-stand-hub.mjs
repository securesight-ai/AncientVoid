#!/usr/bin/env node
/**
 * EPIC-P114 T114.6: ein Prüfstand-Hub je Prozess, gestartet von rules-series.mjs.
 *
 * Der Mess-Hub (scripts/messlauf-hub.mjs) fasst nichts Echtes an, läuft aber nur einmal je
 * Prozess. Deshalb startet der Runner ihn hier je Arm. Die Startmeldung über den Kanal zum
 * Runner nennt Ursprung, Token und den Ordner der Arbeitskopien. Schließt der Runner den Kanal,
 * ist er weg — der Hub stoppt und mit ihm seine Sitzungen.
 *
 * Aufruf durch den Runner: node scripts/eval/rules-stand-hub.mjs '<Optionen als JSON, siehe startMesslaufHub>'
 */
import { dirname } from "node:path";
import { startMesslaufHub } from "../messlauf-hub.mjs";

const hub = await startMesslaufHub(JSON.parse(process.argv[2]));
process.send({ type: "ready", origin: hub.origin, token: hub.token, projectsDir: dirname(hub.project) });
process.on("disconnect", () => void hub.stop().then(() => process.exit(0)));
