import { describe, expect, it } from "vitest";
import { defaultDarkFactoryIo } from "../../../src/features/dark-factory/index.ts";
import { readDarkSettings } from "../../../src/features/dark-factory/application/settings.ts";
import { DarkFactoryConfig } from "../../../src/features/dark-factory/infrastructure/config-schema.ts";

/** EPIC-P112 T112.124: die Einstellungen kommen über das I/O des Aufrufers, nicht über einen Modulzustand. */
describe("dark-factory: I/O pro Instanz", () => {
  const withConfig = (text: string) => ({ ...defaultDarkFactoryIo(), readFileSyncUtf8: () => text });

  it("zwei Aufrufer lesen dieselbe Config-Adresse über ihr eigenes I/O unterschiedlich", () => {
    const an = withConfig(JSON.stringify({ darkFactory: { enabled: true } }));
    const aus = withConfig("{kaputt");
    expect(readDarkSettings("/h.json", DarkFactoryConfig, an)).toMatchObject({ ok: true });
    expect(readDarkSettings("/h.json", DarkFactoryConfig, aus)).toMatchObject({ ok: false });
    expect(readDarkSettings("/h.json", DarkFactoryConfig, an)).toMatchObject({ ok: true });
  });
});
