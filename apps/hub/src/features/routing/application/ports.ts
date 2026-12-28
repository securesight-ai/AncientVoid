/** EPIC-P102 T102.4: Datei- und Crypto-I/O des Routing-Journals. */
export interface RoutingJournalIo {
  randomUUID(): string;
  existsSync(path: string): boolean;
  mkdirSync(path: string): void;
  readFileUtf8(path: string): string;
  /** Hängt an und bringt die Zeile auf die Platte. */
  appendLine(path: string, line: string): void;
}
