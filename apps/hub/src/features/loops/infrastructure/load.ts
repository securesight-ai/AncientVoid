import { isValidLoopFactory } from "@ancientvoid/contracts";
import type { LoopModuleResolver, LoopRegistrationInput } from "../application/ports.ts";
import type { LoopRegistry } from "../application/registry.ts";

/**
 * Lädt die `loops[]` der Konfiguration. Ein Loop, der nicht lädt, nimmt den Hub nicht mit: er bleibt in der
 * Auswahl sichtbar, gesperrt und mit dem Grund (Regel 6), und die Fehler kommen gesammelt zurück.
 */
export async function loadLoops(registry: LoopRegistry, registrations: readonly LoopRegistrationInput[], configPath: string, resolveModule: LoopModuleResolver): Promise<string[]> {
  const errors: string[] = [];
  for (const reg of registrations) {
    if (!reg.enabled) continue;
    try {
      const mod = await resolveModule(reg.module, configPath);
      const candidate = isValidLoopFactory(mod)
        ? mod
        : isValidLoopFactory((mod as { default?: unknown }).default)
          ? (mod as { default: unknown }).default
          : null;
      if (!candidate || !isValidLoopFactory(candidate)) {
        throw new Error(`Modul „${reg.module}“ exportiert createLoopConnector(config?) nicht`);
      }
      const connector = candidate.createLoopConnector(
        reg.config as Readonly<Record<string, unknown>> | undefined,
      );
      if (connector.id !== reg.id) throw new Error(`Connector meldet die Id „${connector.id}“, konfiguriert ist „${reg.id}“`);
      registry.register(connector);
    } catch (err) {
      const reason = `Connector konnte nicht geladen werden: ${err instanceof Error ? err.message : String(err)}`;
      registry.markFailed(reg.id, reason);
      errors.push(`${reg.id}: ${reason}`);
    }
  }
  return errors;
}
