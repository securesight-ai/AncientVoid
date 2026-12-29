import { useEffect, useState } from "preact/hooks";
import type { StudioDraft, StudioProject, StudioState } from "@ancientvoid/contracts";
import type { StudioRequest } from "./ports.ts";

type Document = StudioDraft & { defaults: StudioProject };
export type StudioNotice =
  | { kind: "error"; code: number | undefined }
  | { kind: "saved" }
  | { kind: "valid"; hits: string[] }
  | null;

/** Entwurf, Verlauf und Speicherstand der Regie. Versionskonflikte meldet der Hub mit 409. */
export function useStudioEditor(request: StudioRequest, state: StudioState | null, refresh: (cut: boolean) => void) {
  const [past, setPast] = useState<StudioProject[]>([]);
  const [future, setFuture] = useState<StudioProject[]>([]);
  const [doc, setDoc] = useState<Document>();
  const [draft, setDraft] = useState<StudioProject>();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<StudioNotice>(null);
  const [preview, setPreview] = useState<{ url: string; image: boolean } | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  async function perform(task: () => Promise<void>) {
    setPending(true);
    setNotice(null);
    try {
      await task();
    } catch (e) {
      setNotice({ kind: "error", code: (e as { status?: number }).status });
    } finally {
      setPending(false);
    }
  }
  function post(path: string, data: unknown) {
    return request(path, { method: "POST", body: JSON.stringify(data) });
  }
  function assign(data: Document) {
    setPast([]);
    setFuture([]);
    setDoc(data);
    setDraft(data.project);
    setPreview(null);
  }
  function reload() {
    void perform(async () => assign(await (await request("projekt")).json()));
  }
  useEffect(reload, [request]);

  function show(next: StudioProject) {
    setDraft(next);
    setNotice(null);
    setPreview(null);
  }
  function edit(next: StudioProject) {
    setPast([...past.slice(-49), draft!]);
    setFuture([]);
    show(next);
  }
  function undo() {
    setFuture([...future, draft!]);
    setPast(past.slice(0, -1));
    show(past.at(-1)!);
  }
  function redo() {
    setPast([...past, draft!]);
    setFuture(future.slice(0, -1));
    show(future.at(-1)!);
  }
  function run(action: string) {
    void perform(async () => {
      await post(action, { rev: doc!.rev });
      setPreview(null);
      refresh(action === "kino");
    });
  }
  function recover(id: string) {
    void perform(async () => {
      await post("abgleich", { rev: doc!.rev, id, confirm: true });
      refresh(false);
    });
  }
  function open(path: string) {
    void perform(async () => {
      setPreview(null);
      const blob = await (await request(path)).blob();
      setPreview({ url: URL.createObjectURL(blob), image: path === "motiv" });
    });
  }
  function check() {
    void perform(async () => {
      const data = await (await post("pruefen", { rev: doc!.rev, project: draft })).json();
      setNotice({ kind: "valid", hits: data.hits });
    });
  }
  function save() {
    void perform(async () => {
      const saved = await (await post("projekt", { rev: doc!.rev, project: draft })).json();
      assign({ ...doc!, ...saved });
      setNotice({ kind: "saved" });
      refresh(false);
    });
  }
  function restore(rev: number) {
    void perform(async () => edit((await (await post("version", { rev })).json()).project));
  }
  const dirty = !!doc && JSON.stringify(draft) !== JSON.stringify(doc.project);
  const stale = state?.rev !== doc?.rev;
  const blocked = pending || !state || !!state.busy || dirty || stale;
  return {
    doc, draft, pending, notice, preview, dirty, stale, blocked,
    canUndo: past.length > 0, canRedo: future.length > 0,
    reload, edit, undo, redo, run, recover, open, check, save, restore,
  };
}

