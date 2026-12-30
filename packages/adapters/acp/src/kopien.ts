import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { HarnessConversationCopy } from "@ancientvoid/contracts";

/**
 * Plan Schritt 9 (Punkt 2, Teil 2): was der Harness an Gesprächskopien hält und wie er eine davon
 * vergisst. Der Kenner wird geprüft, bevor er in einen Befehl gerät — ein Pfad oder eine Option wird
 * daraus nicht.
 */
const KENNER = /^[A-Za-z0-9][A-Za-z0-9._-]{2,120}$/;

export function gespraechsKenner(text: string): boolean {
  return KENNER.test(text) && !text.includes("..");
}

/** Nur die oberste Ebene des Ordners — verschachtelte Ordnernamen sind keine Gesprächskenner. */
export async function gespraechsKopien(ordner: string): Promise<HarnessConversationCopy[]> {
  const eintraege = await readdir(ordner, { withFileTypes: true }).catch(() => []);
  return eintraege
    .filter((e) => (e.isDirectory() || e.isFile()) && gespraechsKenner(e.name))
    .map((e) => ({ native: e.name, datei: join(ordner, e.name) }))
    .sort((a, b) => (a.native < b.native ? -1 : 1));
}

export interface KopienBefehl {
  readonly ordner: string;
  readonly removeArgv: readonly string[];
}

/** Der Harness vergisst genau eine Kopie; fehlgeschlagen ist falsch, nie ein stiller Erfolg. */
export async function vergissGespraech(
  befehl: KopienBefehl,
  kenner: string,
  ausfuehren: (befehl: string, argumente: readonly string[]) => Promise<unknown>,
): Promise<boolean> {
  if (!gespraechsKenner(kenner)) return false;
  // FreeHand genügt ein eindeutiger Anfang („a unique prefix is enough“) — mit -y ohne Rückfrage.
  // Gelöscht wird deshalb nur, was in diesem Ordner als voller Eintrag existiert.
  const eintraege = await readdir(befehl.ordner).catch(() => [] as string[]);
  if (!eintraege.includes(kenner)) return false;
  try {
    await ausfuehren(befehl.removeArgv[0]!, [...befehl.removeArgv.slice(1), kenner]);
    return true;
  } catch {
    return false;
  }
}
