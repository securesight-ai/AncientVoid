/** Ein Datei-/Diagnose-Befund im Sammelkorb (EPIC-P46 T46.8). */
export interface FileFeedbackItem {
  path: string;
  revision: string;
  startLine: number;
  endLine: number;
  note: string;
  diagnostic?: { code: string | null; message: string; source: string };
}
