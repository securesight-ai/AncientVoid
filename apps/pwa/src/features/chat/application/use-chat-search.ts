import { useEffect, useRef, useState } from "preact/hooks";
import { createChatSearch, NO_SEARCH, type ChatSearch, type ChatSearchState } from "./chat-search.ts";
import type { ChatSearchPort } from "./ports.ts";

export interface ChatSearchView extends ChatSearchState, Omit<ChatSearch, "stop"> {}

/** Die Suche im Verlauf für die Fläche. Sie lebt dort und nicht in der Leiste: Klappt die zu, bleiben die Treffer. */
export function useChatSearch(port: ChatSearchPort, project: string | null): ChatSearchView {
  const [state, setState] = useState<ChatSearchState>(NO_SEARCH);
  const home = useRef(project);
  home.current = project;
  const search = useRef<ChatSearch | null>(null);
  search.current ??= createChatSearch({ port, project: () => home.current, now: () => new Date(), publish: setState });
  useEffect(() => () => search.current?.stop(), []);
  return { ...state, ...search.current };
}
