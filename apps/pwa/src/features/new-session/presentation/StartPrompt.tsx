import type { ComponentChildren } from "preact";
import { useLayoutEffect, useState } from "preact/hooks";
import type { NewSessionDraftPort } from "../application/ports.ts";

export function createPromptDraft(drafts: NewSessionDraftPort) {
  let text = drafts.readPrompt();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    drafts.writePrompt(text);
  }
  return {
    read: () => text,
    edit(next: string) {
      text = next;
      clearTimeout(timer);
      timer = setTimeout(flush, 400);
    },
    sent(submitted: string) {
      // Während des Starts weitergeschriebener Text bleibt erhalten.
      if (text !== submitted) return;
      clearTimeout(timer);
      timer = undefined;
      text = "";
      drafts.writePrompt("");
    },
    flush,
  };
}

export function StartPrompt({ draft, share, children }: {
  draft: ReturnType<typeof createPromptDraft>;
  share: () => string | null | undefined;
  children: (value: string, change: (next: string) => void) => ComponentChildren;
}) {
  const [value, setValue] = useState(draft.read);
  const change = (next: string) => {
    draft.edit(next);
    setValue(next);
  };
  useLayoutEffect(() => {
    const shared = share();
    if (shared) change(value ? value + "\n\n" + shared : shared);
    const hide = () => { if (document.hidden) draft.flush(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", draft.flush);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", draft.flush);
      draft.flush();
    };
  }, [draft]);
  return <>{children(value, change)}</>;
}
