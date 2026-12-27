// Tier A. Zugang-Hinweis (Nutzerauftrag über Issue #171): Die Karte nennt den
// Zweck des Eintrags und hat einen Anleitung-Knopf. Diese Datei hält die reine
// Logik dahinter: Zweck-Label je Erkennungsart und der Anleitungsauftrag mit
// Name und Pfad — ohne access-instruction.ts ist sie rot.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLanguageSetting } from "../../../src/shared/i18n/index.ts";
import { accessInstructionPrompt, accessPurposeLabel } from "../../../src/features/session/presentation/access-instruction.ts";

function fakeStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

afterEach(() => vi.unstubAllGlobals());

describe("access-instruction (Zweck und Anleitung)", () => {
  it("benennt den Zweck je Erkennungsart — ohne Art kein Zweck", () => {
    fakeStorage();
    setLanguageSetting("de");
    expect(accessPurposeLabel("api")).toBe("die API");
    expect(accessPurposeLabel("database")).toBe("die Datenbank");
    expect(accessPurposeLabel("ssh")).toBe("den SSH-Zugang");
    expect(accessPurposeLabel("sudo")).toBe("den sudo-Befehl");
    expect(accessPurposeLabel(undefined)).toBeNull();
  });

  it("der Anleitungsauftrag nennt Namen, Pfad und Zweck (de)", () => {
    fakeStorage();
    setLanguageSetting("de");
    const prompt = accessInstructionPrompt({ name: "API_KEY", path: "/etc/ancientvoid-broker/secrets.env", access: "api" });
    expect(prompt).toContain("API_KEY");
    expect(prompt).toContain("/etc/ancientvoid-broker/secrets.env");
    expect(prompt).toContain("gebraucht für: die API");
    expect(prompt).toContain("Erklär");
  });

  it("ohne Art bleibt der Zwecksatz weg; der englische Katalog spricht dieselbe Sprache im Aufbau (en)", () => {
    fakeStorage();
    setLanguageSetting("en");
    const mit = accessInstructionPrompt({ name: "API_KEY", path: "/x/secrets.env", access: "api" });
    expect(mit).toContain("used for: the API");
    const ohne = accessInstructionPrompt({ name: "DB_PW", path: "/x/secrets.env" });
    expect(ohne).toContain("DB_PW");
    expect(ohne).not.toContain("used for");
  });
});

it("private Schlüssel und sudo-Regeln führen nicht zur Wertedatei", () => {
  fakeStorage();
  setLanguageSetting("de");
  for (const name of ["PRIVATE_KEY", "SUDO_PASSWORD"]) {
    expect(accessInstructionPrompt({ name, path: "/x/secrets.env" })).not.toContain("secrets.env");
  }
});
