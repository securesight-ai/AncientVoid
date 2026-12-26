import { useEffect, useState } from "preact/hooks";
import type { ReplaySummary, ShelfEntry } from "./ports.ts";
import { useClipboardFrame } from "./frame-context.ts";

/**
 * ADR-0090: Zustand und Abläufe der mehrstufigen Zwischenablage (Stufen, Sprachnachrichten,
 * Einlesen aus anderen Apps, Hinweise). Die Anzeige bekommt Daten und Aktionen.
 */
export function useClipboardShelf() {
  const clipboardFrame = useClipboardFrame();
  const { shelf, ingest } = clipboardFrame;
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<ShelfEntry[]>(() => shelf.visibleShelf());
  const [aufnahmen, setAufnahmen] = useState<ReplaySummary[]>([]);
  // ADR-0093: extern Kopiertes hereinholen — der Schalter bleibt hier sichtbar, weil
  // „die App liest mein Clipboard“ eine Entscheidung ist, keine Selbstverständlichkeit.
  const [an, setAn] = useState(() => ingest.ingestEnabled());
  const [lage, setLage] = useState<"erlaubt" | "verweigert" | "weiss nicht">("weiss nicht");

  const [note, setNote] = useState("");
  const [armed, setArmed] = useState(false);

  const sync = () => setEntries(shelf.visibleShelf());
  const syncVoice = () => void clipboardFrame.replay.listRecordings().then(setAufnahmen);
  // Das Blatt ist appweit montiert — hier hoert die App auf, beim Wiederkommen
  // ins System-Clipboard zu schauen (ADR-0093).
  useEffect(() => ingest.installClipboardIngest(), []);

  useEffect(() => {
    const auf = () => setAn(ingest.ingestEnabled());
    return ingest.subscribeIngest(auf);
  }, []);
  useEffect(() => {
    if (!open) return;
    void ingest.erlaubnisLage().then(setLage);
  }, [open]);

  useEffect(() => {
    const open_ = () => {
      sync();
      setNote("");
      setArmed(false);
      setOpen(true);
    };
    const offOpen = shelf.subscribeOpenShelf(open_);
    const offShelf = shelf.subscribeShelf(sync);
    return () => {
      offOpen();
      offShelf();
    };
  }, []);
  useEffect(() => {
    const off = clipboardFrame.replay.subscribeReplay(syncVoice);
    syncVoice();
    return off;
  }, []);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);

  const insert = async (entry: ShelfEntry) => {
    shelf.useShelf(entry.id);
    const where = await clipboardFrame.paste.pasteTranscript(entry.text, { shelve: false });
    if (where === "nowhere") {
      const ok = await copyBack(entry);
      // Weder Feld noch Zwischenablage — der Satz sagt beides.
      setNote(ok ? "kein Feld fokussiert — in die Zwischenablage geholt" : "weder Feld noch Zwischenablage — Text hier ablesen");
      return;
    }
    setOpen(false);
  };

  const copyBack = async (entry: ShelfEntry): Promise<boolean> => {
    shelf.useShelf(entry.id);
    const ok = await clipboardFrame.copy.copyTextIntoSystem(entry.text);
    // Hier wurde kein Feld versucht — der Satz nennt nur die Zwischenablage.
    setNote(ok ? "in die Zwischenablage zurückgeholt" : "Zwischenablage nicht erreichbar — Text hier ablesen");
    return ok;
  };

  const remove = (entry: ShelfEntry) => {
    shelf.dropShelf(entry.id);
    // ADR-0093: zu einer Bild-Stufe gehört auch ihre Rohpixelf — „entfernen“ meint weg.
    if (entry.asset) void clipboardFrame.images.dropImage(entry.asset);
    sync();
  };

  // ADR-0093: ein Screenshot aus einer anderen App an die Session haengen — derselbe Weg
  // wie die Bueroeklammer (Hochladen, Lese-Status im Anhaenger-Chip).
  const anhaengen = async (entry: ShelfEntry): Promise<void> => {
    if (!entry.asset) return;
    const bild = await clipboardFrame.images.getImage(entry.asset);
    if (!bild) {
      setNote("Bild ist nicht mehr da — die Stufe zeigt ins Leere.");
      remove(entry);
      return;
    }
    const name = `screenshot-${new Date(bild.at).toISOString().replace(/[:.]/g, "-")}.${bild.mime === "image/jpeg" ? "jpg" : "png"}`;
    clipboardFrame.attach.requestAttach(new File([bild.blob], name, { type: bild.mime }));
    shelf.useShelf(entry.id);
    setNote("angehängt — der Anhang wird gelesen (OCR), danach kann er im Chat verwendet werden");
    sync();
  };

  const bildZurueck = async (entry: ShelfEntry): Promise<void> => {
    if (!entry.asset) return;
    const bild = await clipboardFrame.images.getImage(entry.asset);
    if (!bild) {
      setNote("Bild ist nicht mehr da.");
      remove(entry);
      return;
    }
    const geklappt = await clipboardFrame.copy.copyImageIntoSystem(bild.blob, bild.mime);
    if (geklappt) {
      shelf.useShelf(entry.id);
      setNote("Bild in die Zwischenablage zurückgeholt");
    } else {
      setNote("Dieser Browser kann kein Bild ins System-Clipboard legen — „anhängen“ funktioniert.");
    }
    sync();
  };

  const clearAll = () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    shelf.clearShelf();
    setArmed(false);
    sync();
    setNote("Ablage geleert");
  };

  const [voiceBusy, setVoiceBusy] = useState(false);
  const voiceNeu = async (aufnahme: ReplaySummary) => {
    setVoiceBusy(true);
    try {
      setNote((await clipboardFrame.recognize.reRecognize(aufnahme)).note);
    } finally {
      setVoiceBusy(false);
      syncVoice();
    }
  };
  const voiceWeg = async (aufnahme: ReplaySummary) => {
    await clipboardFrame.recognize.discardReplay(aufnahme);
    syncVoice();
  };

  const toggleIngest = (next: boolean) => {
    setAn(next);
    ingest.setIngestEnabled(next);
  };

  return {
    shelf,
    open,
    close: () => setOpen(false),
    entries,
    aufnahmen,
    an,
    toggleIngest,
    lage,
    note,
    armed,
    voiceBusy,
    insert,
    copyBack,
    remove,
    anhaengen,
    bildZurueck,
    clearAll,
    voiceNeu,
    voiceWeg,
  };
}
