import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { URL } from "node:url";

// EPIC-P131 T131.9: install.sh verteilt den Pool als Tar-Archiv und die Brücke per install. Fehlt ein
// Modul, das server.mjs oder bridge.mjs importiert, stirbt der Dienst auf dem Evo beim Start — ohne
// diesen Test wäre das erst live sichtbar geworden (stromzaehler.mjs und metriken.mjs fehlten).
const skript = readFileSync(new URL("./install.sh", import.meta.url), "utf8");

/** Alles, was `datei` aus dem eigenen Ordner importiert — rekursiv, nur relative Pfade. */
function importierteModule(datei, gesehen = new Set()) {
  if (gesehen.has(datei)) return new Set();
  gesehen.add(datei);
  const text = readFileSync(new URL("./" + datei, import.meta.url), "utf8");
  const treffer = new Set([datei]);
  for (const m of text.matchAll(/from\s+"\.\/([^"]+\.mjs)"/g)) for (const x of importierteModule(m[1], gesehen)) treffer.add(x);
  return treffer;
}

const tarListe = () => {
  const zeile = skript.split("\n").find((l) => l.startsWith("tar cf - "));
  return zeile.slice("tar cf - ".length).split(" | ")[0].trim().split(/\s+/);
};

test("install.sh: der Pool bekommt jedes Modul, das server.mjs braucht — rekursiv", () => {
  const verteilt = new Set(tarListe());
  for (const modul of importierteModule("server.mjs")) expect(verteilt.has(modul), `${modul} fehlt im Tar-Archiv`).toBe(true);
  expect(verteilt.has("stromzaehler.mjs")).toBe(true);
  expect(verteilt.has("metriken.mjs")).toBe(true);
  expect(verteilt.has("ancientvoid-models.service")).toBe(true);
});

test("install.sh: die Brücke bekommt jedes Modul, das bridge.mjs braucht", () => {
  const zeile = skript.split("\n").find((l) => l.startsWith("install -m600 "));
  const verteilt = new Set(zeile.slice('install -m600 '.length).split(' "')[0].trim().split(/\s+/));
  for (const modul of importierteModule("bridge.mjs")) expect(verteilt.has(modul), `${modul} fehlt bei install der Brücke`).toBe(true);
});

test("install.sh: nichts Verteiltes ist ein totes Modul — jede Datei der Listen existiert", () => {
  for (const name of [...tarListe(), ...skript.split("\n").find((l) => l.startsWith("install -m600 ")).slice('install -m600 '.length).split(' "')[0].trim().split(/\s+/)]) {
    expect(() => readFileSync(new URL("./" + name, import.meta.url)), name).not.toThrow();
  }
});
