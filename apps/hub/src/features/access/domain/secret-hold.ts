import { SECRET_HELD, secretGuard, type SecretGuard, type SecretHold } from "@ancientvoid/contracts";

function strings(value: unknown, into: string[], depth = 0): string[] {
  if (typeof value === "string") into.push(value);
  else if (depth < 6 && typeof value === "object" && value !== null) for (const item of Object.values(value)) strings(item, into, depth + 1);
  return into;
}

/** EPIC-P97 T97.3: nothing was stored or delivered. Carries where to enter the value, never the value. */
export class SecretHeldError extends Error implements SecretHold {
  readonly code = SECRET_HELD;
  readonly path: string;
  readonly names: string[];

  constructor(path: string, names: string[]) {
    super(`Angehalten: Die Nachricht enthält ein Geheimnis. Trage es in ${path} ein (${names.join(", ")}) und schreibe nur den Namen.`);
    this.name = "SecretHeldError";
    this.path = path;
    this.names = names;
  }
}

/** The hold for a text a person (or an automation) wants to hand to an agent; null: it may pass. */
export function secretHold(path: string, input: unknown, guard: SecretGuard = secretGuard): SecretHeldError | null {
  const names = new Set(strings(input, []).flatMap((text) => guard.holds(text)));
  return names.size ? new SecretHeldError(path, [...names]) : null;
}
