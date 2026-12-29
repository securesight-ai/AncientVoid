/**
 * Plan Schritt 9 (Punkt 2, Teil 2): Harnesses halten eigene Kopien der Gespräche — FreeHand etwa in
 * `~/.freehand/sessions`. Ein Löschen im Hub lässt diese Kopie bisher stehen. Deshalb zwei schmale
 * Meldeformen: was der Harness an Kopien hält, und der Kenner, mit dem er eine davon vergisst.
 */
export interface HarnessConversationCopy {
  /** Kenner des Gesprächs im Harness selbst (FreeHand: `20261229-144655-c79187`). */
  native: string;
  /** Ort der Kopie auf diesem Rechner — nur genannt, nie vom Hub gedeutet. */
  datei: string;
}
