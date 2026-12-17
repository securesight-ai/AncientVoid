const TOKEN_KEY = "ancientvoid.token";

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? "";
}

export function setToken(token: string): void {
  // T8.2/AC-P8-4: another token is another person's device state — drafts
  // and cached views of the previous one must not show up (BUG-0405: status notes and review outbox too).
  if (localStorage.getItem(TOKEN_KEY) !== token) {
    for (const key of Object.keys(localStorage)) {
      if (
        key.startsWith("ancientvoid.draft.") ||
        key.startsWith("ancientvoid.newSession") ||
        key.startsWith("ancientvoid.tail.") ||
        key.startsWith("ancientvoid.tailScroll.") ||
        key.startsWith("ancientvoid.status-note.") ||
        key.startsWith("av-review-outbox-")
      ) {
        localStorage.removeItem(key);
      }
    }
    void caches?.delete?.("ancientvoid-api").catch(() => undefined);
  }
  localStorage.setItem(TOKEN_KEY, token);
}
