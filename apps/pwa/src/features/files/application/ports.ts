import type { CodeFile, DiagnosticsResult, FileMeta, FileRange, FormatResult, ProjectTrust, TreeListing } from "@ancientvoid/contracts";
import type { FileFeedbackItem } from "../domain/feedback.ts";
import type { FilesState } from "../domain/files-model.ts";

/** Lesender und prüfender Zugriff auf Dateien eines Hosts. */
export interface FilesApi {
  codeTree(target: string, path: string, offset?: number, ignored?: boolean, init?: RequestInit): Promise<TreeListing>;
  codeMeta(target: string, path: string): Promise<FileMeta>;
  codeRange(target: string, path: string, opts: { offset: number; length?: number; rev: string; as: "text" | "bytes"; encoding?: string }): Promise<FileRange>;
  codeLine(target: string, path: string, line: number, rev: string): Promise<{ revision: string; offset: number; line: number }>;
  codeFind(target: string, path: string, q: string, from: number, rev: string, cs: boolean): Promise<{ found: boolean; revision: string; lineOffset?: number; line?: number; column?: number; length?: number; scannedBytes?: number }>;
  codeFileAt(target: string, path: string, sha: string): Promise<CodeFile>;
  codeArchive(target: string, path: string): Promise<{ revision: string; entries: { name: string; size: number; compressedSize: number; directory: boolean; encrypted: boolean }[]; total: number; truncated: boolean }>;
  codeOffice(target: string, path: string): Promise<{ revision: string; sections: { title: string; text: string }[]; note: string; sheets?: { name: string; rows: string[][]; truncated: boolean }[] }>;
  codeRawUrl(target: string, path: string, rev: string): Promise<string>;
  /** Text lokaler Dateien schreiben, gebunden an die Revision. */
  saveText(target: string, path: string, revision: string, text: string): Promise<void>;
  /** Text prüfen und formatieren, ohne zu schreiben. `base` ist der gespeicherte Stand. */
  formatText(target: string, path: string, text: string, base: string): Promise<FormatResult>;
  diagnosticsRun(target: string, path: string): Promise<DiagnosticsResult>;
  diagnosticsTrust(target: string): Promise<ProjectTrust>;
  diagnosticsSetTrust(target: string, trusted: boolean): Promise<ProjectTrust>;
  fileFeedbackPreview(sessionId: string, items: FileFeedbackItem[]): Promise<{ prompt: string; stale: { path: string; reason: string | null }[] }>;
  fileFeedbackSend(sessionId: string, items: FileFeedbackItem[], operationId: string): Promise<{ ok: boolean }>;
  projects(): Promise<{ projects: { name: string; path: string }[] }>;
}

/** Ungespeicherter Text samt der Revision, auf der er beruht. */
export interface FileDraft {
  text: string;
  revision: string;
}

export interface FileDraftStore {
  read(key: string): FileDraft | null;
  write(key: string, draft: FileDraft | null): void;
}

export interface FilesStateStore {
  load(): FilesState;
  save(state: FilesState): void;
}
