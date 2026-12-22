/** Ein Treffer der Dokumentsuche — gleich für qmd und den lokalen Durchlauf (die PWA unterscheidet nicht). */
export interface SearchResult {
  file: string;
  line: number;
  title: string;
  snippet: string;
  score: number;
}
