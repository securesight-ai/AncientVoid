import { shellCommandOf } from "@ancientvoid/contracts";
import { tComposer } from "../i18n.ts";

/** EPIC-P126 (ADR-0168): der Hinweis im Feld, sobald der Text ein Befehl ist — vor dem Senden. */
export function shellHint(value: string): string | null {
  return shellCommandOf(value) === null ? null : tComposer("composer.shell_hint");
}
