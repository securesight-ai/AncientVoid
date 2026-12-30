import { useEffect, useRef } from "preact/hooks";
import {
  geschichteNeu,
  notiz,
  rückTaste,
  schrittVor,
  schrittZurück,
  type Geschichte,
} from "../domain/entwurfsgeschichte.ts";

/**
 * Rückgängig und Wiederherstellen für ein Eingabefeld — in Bewegungen statt in Zeichen.
 * Der Browser kann nur zeichenweise zurück; für einen umgestellten Satz ist das unbrauchbar.
 * Der Stapel lebt nur in dieser Seite (kein Speicher); die dauerhafte Wiedervorholung ist der
 * Prompt-Ring (ADR-0104).
 */
export function useEntwurfRückgängig(opts: {
  value: string;
  onChange: (text: string) => void;
  inputRef: { current: HTMLTextAreaElement | null };
}) {
  const { value, onChange, inputRef } = opts;
  const stapel = useRef<Geschichte>(geschichteNeu(value, 0, Date.now()));
  const eigenerSprung = useRef(false);

  useEffect(() => {
    const feld = inputRef.current;
    const cursor = typeof feld?.selectionStart === "number" ? feld.selectionStart : value.length;
    // Ein eigener Sprung ist schon verbucht; er darf nicht als neue Änderung zählen.
    stapel.current = eigenerSprung.current
      ? { ...stapel.current, aktuell: { text: value, cursor } }
      : notiz(stapel.current, value, cursor, Date.now());
    eigenerSprung.current = false;
  }, [value, inputRef]);

  useEffect(() => {
    const feld = inputRef.current;
    if (!feld) return;
    const beimTastendruck = (ereignis: KeyboardEvent) => {
      const richtung = rückTaste(ereignis);
      if (!richtung) return;
      const sprung = richtung === "zurück" ? schrittZurück(stapel.current) : schrittVor(stapel.current);
      if (!sprung) return;
      ereignis.preventDefault();
      eigenerSprung.current = true;
      stapel.current = sprung.geschichte;
      onChange(sprung.stand.text);
      requestAnimationFrame(() => {
        const feldJetzt = inputRef.current;
        if (!feldJetzt) return;
        feldJetzt.focus();
        const zeiger = Math.min(Math.max(0, sprung.stand.cursor), feldJetzt.value.length);
        feldJetzt.setSelectionRange(zeiger, zeiger);
      });
    };
    feld.addEventListener("keydown", beimTastendruck);
    return () => feld.removeEventListener("keydown", beimTastendruck);
  }, [inputRef, onChange]);
}
