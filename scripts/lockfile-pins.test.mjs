import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { URL } from "node:url";

// EPIC-P113 T113.5: css-what vor 8.1.0 ist verwundbar (GHSA-9j36-46c5-8qff,
// GHSA-2xp8-p559-r942, GHSA-4x64-245j-54h4). Der Override in package.json hält
// css-select 5 auf css-what 8.1.0, obwohl css-select 5 ^6.1.0 verlangt. Dieser
// Wächter hält beide Enden fest: Fehlt der Override oder steht eine ältere
// Instanz im Lockfile, ist verify rot. Ist upstream angekommen, weil kein
// css-select 5 mehr im Lockfile liegt, meldet er den wirkungslosen Override.

const PATCHED = "8.1.0";

function parts(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version ?? "");
  return match ? match.slice(1).map(Number) : null;
}

function below(version, floor) {
  const a = parts(version);
  const b = parts(floor);
  if (!a || !b) return true;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
}

function cssWhatPins(overrides) {
  const pins = [];
  for (const [key, value] of Object.entries(overrides ?? {})) {
    if (typeof value === "string" && key === "css-what") pins.push(value);
    if (value && typeof value === "object" && "css-what" in value) pins.push(value["css-what"]);
  }
  return pins;
}

export function pinProblem(pkg, lock) {
  const entries = Object.entries(lock.packages ?? {});
  for (const [path, entry] of entries) {
    if (/(^|\/)node_modules\/css-what$/.test(path) && below(entry.version, PATCHED)) {
      return `css-what ${entry.version} in ${path} ist älter als ${PATCHED}`;
    }
  }
  const needsOverride = entries.some(([path, entry]) => /(^|\/)node_modules\/css-select$/.test(path) && parts(entry.version)?.[0] === 5);
  const pinned = cssWhatPins(pkg.overrides).some((version) => !below(version, PATCHED));
  if (needsOverride && !pinned) return `css-select 5 verlangt css-what ^6.1.0, kein Override auf ${PATCHED} in package.json`;
  if (!needsOverride && pinned) return 'Override "css-select@5 → css-what" wirkt auf kein Paket mehr — entfernen (T113.5)';
  return null;
}

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));

function fixture({ cssWhat = PATCHED, nested, cssSelect = "5.2.2", overrides = { "css-select@5": { "css-what": PATCHED } } } = {}) {
  return {
    pkg: { overrides },
    lock: {
      packages: {
        "node_modules/css-select": { version: cssSelect, dependencies: { "css-what": cssSelect.startsWith("5") ? "^6.1.0" : "^8.0.0" } },
        "node_modules/css-what": { version: cssWhat },
        ...(nested ? { "node_modules/sonst/node_modules/css-what": { version: nested } } : {}),
      },
    },
  };
}

describe("css-what-Pin im Lockfile (P113 T113.5)", () => {
  it("das Repo trägt nur css-what ab 8.1.0 und der Override ist genau so lange nötig, wie css-select 5 im Lockfile liegt", () => {
    expect(pinProblem(pkg, lock)).toBeNull();
  });

  it("eine ältere css-what-Instanz wird gemeldet, auch wenn der Override noch steht", () => {
    const { pkg: p, lock: l } = fixture({ cssWhat: "6.2.2" });
    expect(pinProblem(p, l)).toBe("css-what 6.2.2 in node_modules/css-what ist älter als 8.1.0");
  });

  it("eine zweite, verschachtelte ältere Instanz wird gemeldet", () => {
    const { pkg: p, lock: l } = fixture({ nested: "6.1.0" });
    expect(pinProblem(p, l)).toBe("css-what 6.1.0 in node_modules/sonst/node_modules/css-what ist älter als 8.1.0");
  });

  it("ohne Override neben css-select 5 wird die nächste Lockfile-Änderung zurückfallen", () => {
    const { pkg: p, lock: l } = fixture({ overrides: {} });
    expect(pinProblem(p, l)).toBe("css-select 5 verlangt css-what ^6.1.0, kein Override auf 8.1.0 in package.json");
  });

  it("ist css-select 5 weg, gehört der Override entfernt", () => {
    const { pkg: p, lock: l } = fixture({ cssSelect: "7.0.0" });
    expect(pinProblem(p, l)).toBe('Override "css-select@5 → css-what" wirkt auf kein Paket mehr — entfernen (T113.5)');
  });

  it("ein Override ohne Bereich (nur css-what) gilt genauso", () => {
    const { pkg: p, lock: l } = fixture({ overrides: { "css-what": "8.1.0" } });
    expect(pinProblem(p, l)).toBeNull();
  });

  it("ohne css-what und ohne Override gibt es nichts zu bemängeln", () => {
    expect(pinProblem({ overrides: {} }, { packages: {} })).toBeNull();
  });
});
