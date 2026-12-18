import { describe, expect, it } from "vitest";
import { findHerdrOnPath, herdrTerminalTarget } from "../../../src/features/terminal/application/herdr-target.ts";
import { defaultTerminalIo } from "../../../src/features/terminal/index.ts";

const io = defaultTerminalIo();

const PATHS = {
  empty: "",
  none: "/usr/bin:/bin",
  hit: "/usr/local/bin:/usr/bin",
  relative: "bin:./tools",
};

/** ADR-0087 Nachtrag 2026-11-28: Nutzerentscheid — herdr läuft als
 * Terminal-Ziel im Terminal-Tab (Autodetect aus PATH, vor den Shells,
 * config first bleibt). Die Evaluation 2026-10-26 bleibt für die
 * Runner-Ebene unberührt. */
describe("findHerdrOnPath", () => {
  it("findet die erste ausführbare herdr-Binärdatei", () => {
    const seen: string[] = [];
    const path = findHerdrOnPath(io, PATHS.hit, (candidate) => {
      seen.push(candidate);
      return candidate === "/usr/bin/herdr";
    });
    expect(path).toBe("/usr/bin/herdr");
    expect(seen).toEqual(["/usr/local/bin/herdr", "/usr/bin/herdr"]);
  });

  it("ohne Treffer: null", () => {
    expect(findHerdrOnPath(io, PATHS.none, () => false)).toBeNull();
    expect(findHerdrOnPath(io, PATHS.empty, () => true)).toBeNull();
  });

  it("relative PATH-Einträge werden ignoriert (cwd-abhängig, nicht deterministisch)", () => {
    expect(findHerdrOnPath(io, PATHS.relative, () => true)).toBeNull();
  });
});

describe("herdrTerminalTarget", () => {
  it("liefert das Ziel herdr mit absolutem Pfad, wenn eine Installation gefunden wurde", () => {
    expect(herdrTerminalTarget([], "/usr/bin/herdr")).toEqual({
      id: "herdr",
      label: "Herdr",
      local: true,
      shell: "/usr/bin/herdr",
    });
  });

  it("null, wenn PATH keine herdr hat", () => {
    expect(herdrTerminalTarget([], null)).toBeNull();
  });

  it("null, wenn die Config die id schon belegt (Betreiber-Integration bleibt autoritativ)", () => {
    expect(herdrTerminalTarget([{ id: "herdr", label: "Eigener Herdr", local: true }], "/usr/bin/herdr")).toBeNull();
  });

  it("null, wenn ein lokales Config-Ziel bereits herdr als Shell startet", () => {
    expect(
      herdrTerminalTarget([{ id: "evo", label: "evox2", ssh: "evo" }, { id: "myherdr", label: "My Herdr", local: true, shell: "/usr/local/bin/herdr" }], "/usr/bin/herdr"),
    ).toBeNull();
  });

  it("ssh-Ziele und andere Shells stören nicht", () => {
    expect(herdrTerminalTarget([{ id: "evo", label: "evox2", ssh: "evo" }, { id: "hub", label: "Hub-Host", local: true }], "/usr/bin/herdr")).toEqual({
      id: "herdr",
      label: "Herdr",
      local: true,
      shell: "/usr/bin/herdr",
    });
  });
});
