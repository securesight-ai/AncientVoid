import { useEffect, useRef, useState } from "preact/hooks";
import type { ChatEingabePorts } from "./ports.ts";

/**
 * Die eigenen Eingaben dieser Unterhaltung (ADR-0104) — im Chat mit Pfeiltasten und Liste.
 * Der Ring ist Gerätezustand je Unterhaltung und liegt beim Composer-Feature; die App reicht
 * ihn hier durch. Es wird derselbe Ring angesprochen, nie ein zweiter angelegt.
 */
export interface ChatVerlauf {
  einträge: string[];
  index: number;
  offen: boolean;
  öffnen(offen: boolean): void;
  /** Blättern mit dem Pfeil; null, wenn der Pfeil dem Cursor gehört. */
  blättern(richtung: "zurück" | "vor", feld: HTMLTextAreaElement | null, wert: string): string | null;
  /** Der App-Rahmen hat die Helfer gereicht — das Feld hängt sie an. */
  eingabe: ChatEingabePorts;
  /** Einen Eintrag aus der Liste holen; der Aufrufer setzt ihn ins Feld. */
  nehmen(text: string): string;
  /** Eine gesendete Frage einreihen. */
  merken(text: string): void;
}

export function useChatVerlauf(sessionId: string | null, eingabe: ChatEingabePorts): ChatVerlauf {
  const [einträge, setEinträge] = useState<string[]>(() => (sessionId ? eingabe.lese(sessionId) : []));
  const [index, setIndex] = useState(-1);
  const [offen, setOffen] = useState(false);
  const entwurf = useRef("");

  useEffect(() => {
    setEinträge(sessionId ? eingabe.lese(sessionId) : []);
    setIndex(-1);
    setOffen(false);
    entwurf.current = "";
  }, [sessionId]);

  const blättern = (richtung: "zurück" | "vor", feld: HTMLTextAreaElement | null, wert: string): string | null => {
    if (einträge.length === 0) return null;
    const zeiger = typeof feld?.selectionStart === "number" ? feld.selectionStart : wert.length;
    if (!eingabe.pfeilErlaubt(richtung, wert, zeiger, index)) return null;
    if (index < 0) entwurf.current = wert;
    const sprung = eingabe.blättere(einträge, index, richtung, entwurf.current);
    setIndex(sprung.index);
    return sprung.text;
  };

  return {
    eingabe,
    einträge,
    index,
    offen,
    öffnen: (offenJetzt: boolean) => setOffen(offenJetzt),
    blättern,
    nehmen: (text: string) => {
      setIndex(-1);
      entwurf.current = "";
      return text;
    },
    merken: (text: string) => {
      if (!sessionId) return;
      setEinträge(eingabe.reiheEin(sessionId, text));
      setIndex(-1);
    },
  };
}
