import type { AdapterHeadless } from "@ancientvoid/contracts";

/**
 * ADR-0140: ein Zug ohne Menschen für Loops — live belegt 01.12.2026 (codex-cli 0.172.0): `exec`
 * fragt nie; mit workspace-write bleibt .git schreibgeschützt (Commit scheiterte), committen kann
 * nur danger-full-access — die Standardform eines Loop-Agenten schaltet die Sandbox deshalb aus.
 * Ohne die extraArgs der Registrierung (deren --model ist der Katalog-Default; doppelte Flags blieben).
 */
export function headlessForm(command: string): AdapterHeadless {
  return { argv: [command, "exec", "--sandbox", "danger-full-access", "{prompt}"], model: ["--model", "{model}"] };
}
