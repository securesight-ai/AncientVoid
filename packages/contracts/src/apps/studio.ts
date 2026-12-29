export type StudioProject = {
  version: 1;
  id: "approvals";
  fps: 24;
  frames: 360;
  shots: { id: string; frames: number; note: string }[];
  recipe: { seed: number; videoSeed: number; bild: string; bewegung: string };
};
export type StudioDraft = { rev: number; project: StudioProject };
export type StudioState = {
  busy: string;
  orphan: string | null;
  result: string;
  rev: number;
  jobs: { id: string; rev: number; action: string; started: string; ended: string | null; state: "running" | "done" | "failed" }[];
};
