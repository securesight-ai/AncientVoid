/** T112.102b: Gerätezustand der Session-Fläche (localStorage/sessionStorage) hinter einem Port. */
import type { LocalDraft, ReviewOutboxEntry, SessionDeviceStore } from "../application/ports.ts";
import { loadChatPreset, saveChatPreset } from "./event-filter.ts";
import { preselectProject, preselectPrompt } from "./new-session-prefill.ts";
import { takeHandOver } from "./hand-over.ts";
import { getSeen, markSeen } from "./seen.ts";
import { loadTail, saveTail } from "./tail-cache.ts";
import { readTailScroll, writeTailScroll } from "./tail-scroll.ts";

const QUEUE_DELIVERY = "ancientvoid.queueDelivery";
const CONTROLS_HIDDEN = "ancientvoid.controlsHidden";
const RUN_OPEN = "av.run-open";
const HEAD_FOLDED = "av.session-head-folded";
const SOURCE_VIEW = "ancientvoid.source-view";
const PENDING_CODE_SEARCH = "ancientvoid.pendingCodeSearch";

const noteKey = (id: string) => `ancientvoid.status-note.${id}`;
const OPEN_STATUS_NOTE = "ancientvoid.open-status-note";

const outboxKey = (sessionId: string) => `av-review-outbox-${sessionId}`;

const turnsKey = (sessionId: string) => `ancientvoid.turns.${sessionId}`;

function readDraft(key: string): LocalDraft | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null") as LocalDraft | null;
    return v && typeof v.text === "string" ? v : null;
  } catch {
    return null;
  }
}

const PROFILE = "ancientvoid.interfaceProfile";
const PROFILE_EVENT = "ancientvoid:profile-change";

export const sessionDeviceStore: SessionDeviceStore = {
  profile: {
    read() {
      const value = localStorage.getItem(PROFILE);
      return value === "chat" || value === "coding" || value === "full" ? value : null;
    },
    save(value) {
      localStorage.setItem(PROFILE, value);
      window.dispatchEvent(new Event(PROFILE_EVENT));
    },
    subscribe(listener) {
      const changed = (event: StorageEvent) => { if (!event.key || event.key === PROFILE) listener(); };
      window.addEventListener("storage", changed);
      window.addEventListener(PROFILE_EVENT, listener);
      return () => {
        window.removeEventListener("storage", changed);
        window.removeEventListener(PROFILE_EVENT, listener);
      };
    },
  },
  tailCache: { load: loadTail, save: saveTail },
  takeHandOver,
  getSeen,
  markSeen,
  readDraft,
  writeDraft: (key, d) => {
    if (!d.text && d.attachmentIds.length === 0 && !d.dirty) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(d));
  },
  removeDraft: (key) => localStorage.removeItem(key),
  loadChatPreset,
  saveChatPreset,
  readTailScroll,
  writeTailScroll,
  loadQueueDelivery: () => (typeof localStorage !== "undefined" && localStorage.getItem(QUEUE_DELIVERY) === "now" ? "now" : "queue"),
  saveQueueDelivery: (mode) => {
    try {
      localStorage.setItem(QUEUE_DELIVERY, mode);
    } catch {
      /* privater Modus: die Wahl gilt dann nur für diesen Laden */
    }
  },
  loadControlsHidden: () => {
    const stored = localStorage.getItem(CONTROLS_HIDDEN);
    return stored === null ? null : stored === "1";
  },
  loadRunOpen: () => localStorage.getItem(RUN_OPEN) === "1",
  saveRunOpen: (open) => localStorage.setItem(RUN_OPEN, open ? "1" : "0"),
  loadHeadFolded: () => localStorage.getItem(HEAD_FOLDED) === "1",
  saveHeadFolded: (folded) => {
    try {
      localStorage.setItem(HEAD_FOLDED, folded ? "1" : "0");
    } catch {
      /* privater Modus: die Wahl gilt dann nur für diesen Laden */
    }
  },
  saveControlsHidden: (hidden) => localStorage.setItem(CONTROLS_HIDDEN, hidden ? "1" : "0"),
  readSourceView: () => JSON.parse(sessionStorage.getItem(SOURCE_VIEW) ?? "null") as { hash?: string; view?: string } | null,
  readStatusNote: (id) => (localStorage.getItem(noteKey(id)) ?? "").slice(0, 400),
  writeStatusNote: (id, text) => {
    if (text.trim()) localStorage.setItem(noteKey(id), text.slice(0, 400));
    else localStorage.removeItem(noteKey(id));
  },
  takeOpenStatusNote: (id) => {
    if (sessionStorage.getItem(OPEN_STATUS_NOTE) !== id) return false;
    sessionStorage.removeItem(OPEN_STATUS_NOTE);
    return true;
  },
  readReviewOutbox: (id) => {
    try {
      return JSON.parse(localStorage.getItem(outboxKey(id)) ?? "[]") as ReviewOutboxEntry[];
    } catch {
      return [];
    }
  },
  writeReviewOutbox: (id, entries) => {
    if (entries.length === 0) localStorage.removeItem(outboxKey(id));
    else localStorage.setItem(outboxKey(id), JSON.stringify(entries));
  },
  preselectProject,
  preselectPrompt,
  readTurnFolds: (id) => {
    try {
      return JSON.parse(sessionStorage.getItem(turnsKey(id)) ?? "{}") as Record<string, boolean>;
    } catch {
      return {};
    }
  },
  writeTurnFolds: (id, folds) => {
    try {
      sessionStorage.setItem(turnsKey(id), JSON.stringify(folds));
    } catch {
      // Gerätezustand ist Bequemlichkeit, kein Fehler.
    }
  },
  clearSourceView: () => sessionStorage.removeItem(SOURCE_VIEW),
  readPendingCodeSearch: () => JSON.parse(sessionStorage.getItem(PENDING_CODE_SEARCH) ?? "null") as { sessionId?: string } | null,
};
