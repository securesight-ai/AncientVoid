import type { FileFeedbackItem } from "../domain/feedback.ts";

/** EPIC-P46 T46.8: Sammelkorb für Datei-/Diagnose-Befunde — flüchtig im Tab, Versand nur nach Vorschau. */
export function createBasket() {
  const excerpts = new WeakMap<FileFeedbackItem, string>();
  let items: FileFeedbackItem[] = [];
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());

  return {
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    get: () => items,
    excerpt: (item: FileFeedbackItem) => excerpts.get(item) ?? "",
    add(item: FileFeedbackItem, excerpt = "") {
      excerpts.set(item, excerpt.slice(0, 400));
      items = [...items.filter((i) => !(i.path === item.path && i.startLine === item.startLine && i.endLine === item.endLine)), item];
      emit();
    },
    remove(index: number) {
      items = items.filter((_, i) => i !== index);
      emit();
    },
    clear() {
      items = [];
      emit();
    },
  };
}
export type FilesBasket = ReturnType<typeof createBasket>;
