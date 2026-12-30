import { useEffect, useRef, useState } from "preact/hooks";
import type { ChatConversation } from "./conversation.ts";

/** Eine Stelle im offenen Gespräch, zu der die Fläche rollt. Jeder Sprung ist ein neues Objekt, auch zur selben Stelle. */
export interface ChatSpot {
  seq: number;
  /** Fundwörter, die dort hervorgehoben werden. */
  words: readonly string[];
}

/**
 * Der Sprung vom Treffer zur Nachricht (ADR-0191). Die Adresse nennt sie, damit Zurück und Neuladen gehen; die Fundwörter
 * bleiben im Gerät. Liegt sie vor dem geladenen Stück, wird bis dorthin nachgeladen, bevor die Fläche rollt.
 */
export function useChatJump(conversation: ChatConversation, sessionId: string | null, seq: number | null) {
  const words = useRef<readonly string[]>([]);
  const [again, setAgain] = useState(0);
  const [spot, setSpot] = useState<ChatSpot | null>(null);
  const { sessionId: open, loading, entries } = conversation.state();
  const loaded = open === sessionId && !loading && entries.length > 0;
  useEffect(() => {
    if (!loaded || seq === null) return;
    let valid = true;
    const show = (): void => { if (valid) setSpot({ seq, words: words.current }); };
    // Kommt der ältere Teil nicht, zeigt die Fläche das Nächstliegende.
    void conversation.reach(seq).then(show, show);
    return () => { valid = false; };
  }, [conversation, sessionId, seq, loaded, again]);
  /** Vor dem Öffnen eines Treffers: Steht er schon da, rollt die Fläche noch einmal hin. */
  const aim = (hit: { sessionId: string; seq: number | null; words: readonly string[] }): void => {
    words.current = hit.words;
    if (hit.sessionId === sessionId && hit.seq === seq) setAgain((nth) => nth + 1);
  };
  return { spot, aim };
}
