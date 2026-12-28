import { replaceFrames, importCompanion, downloadCompanion } from "./companion-files.ts";
import type { GalleryPort } from "../application/ports.ts";
import type { Gallery } from "../domain/companion.ts";

const slot = "ancientvoid.companions.v1";

export function createGallery(): GalleryPort {
  return {
    replaceFrames, importCompanion, downloadCompanion,
    read() {
      try {
        const value = JSON.parse(localStorage.getItem(slot) ?? "null") as Gallery | null;
        if (value && value.items.every((item) => item.image.startsWith("data:image/png;base64,") && Array.isArray(item.timing))) return value;
      } catch {
        // Ohne Browserspeicher bleibt Nyx verfügbar.
      }
      return { active: "", items: [] };
    },
    save(value) {
      localStorage.setItem(slot, JSON.stringify(value));
      window.dispatchEvent(new Event(slot));
    },
    subscribe(listener) {
      const storage = (e: StorageEvent) => { if (!e.key || e.key === slot) listener(); };
      window.addEventListener(slot, listener);
      window.addEventListener("storage", storage);
      return () => {
        window.removeEventListener(slot, listener);
        window.removeEventListener("storage", storage);
      };
    },
  };
}
