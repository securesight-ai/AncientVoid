import { useEffect, useState } from "preact/hooks";
import { asksNearby } from "../domain/near.ts";
import type { ChatPlace, ChatPlaceState } from "./chat-place.ts";

export interface ChatPlaceView extends ChatPlaceState, Pick<ChatPlace, "toggle" | "accept" | "dismiss"> {
  /** Die Frage dreht sich um die Nähe, und der Standort ist aus. */
  offered: boolean;
}

export function useChatPlace(place: ChatPlace, draft: string): ChatPlaceView {
  const [state, setState] = useState<ChatPlaceState>(() => place.state());
  /** Einmal abgelehnt heißt: bis zum nächsten Öffnen der App nicht wieder fragen. */
  const [declined, setDeclined] = useState(false);
  const typing = draft.trim() !== "";
  useEffect(() => place.subscribe(setState), [place]);
  useEffect(() => {
    if (typing) place.warm();
  }, [place, typing]);
  return {
    ...state,
    offered: state.phase === "off" && !declined && asksNearby(draft),
    toggle: place.toggle,
    accept: place.accept,
    dismiss: () => {
      setDeclined(true);
      place.dismiss();
    },
  };
}
