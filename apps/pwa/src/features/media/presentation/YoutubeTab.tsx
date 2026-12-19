import { useEffect, useState } from "preact/hooks";
import type { PlayerPasteRecord } from "@ancientvoid/contracts";
import { useMediaFrame } from "../application/frame-context.ts";
import { Button, Card, Chip } from "../../../shared/ui/index.ts";
import { tMedia } from "../i18n.ts";

/**
 * EPIC-P104 (ADR-0147): Tab YouTube — URL reinpasten, cliamp expandiert `list=`
 * selbst; die letzten Einfügungen bleiben sichtbar (Historie aus der JSONL des
 * Hubs, K7). Pure Teile sind separiert, damit der Test sie ohne Hub prüft.
 */
export function PasteHistory({ records }: { records: PlayerPasteRecord[] }) {
  return (
    <Card>
      <h3>{tMedia("media.paste_history")}</h3>
      {records.length === 0 && <div class="dim">{tMedia("media.paste_history")}: —</div>}
      <ul class="media-pastes">
        {records.map((r) => (
          <li key={r.id}>
            <a href={r.url} target="_blank" rel="noopener">
              {r.url}
            </a>{" "}
            <Chip tone={r.ok ? "ok" : "err"} disabled aria-label={r.ok ? tMedia("media.paste_ok") : tMedia("media.paste_failed")}>{r.ok ? "✓" : `✗ ${r.detail ?? tMedia("media.not_available")}`}</Chip>{" "}
            <span class="dim">{r.at.slice(11, 19)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function YoutubeTab() {
  const mediaFrame = useMediaFrame();
  const [records, setRecords] = useState<PlayerPasteRecord[]>([]);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void mediaFrame.player
      .pastes()
      .then((x) => setRecords(Array.isArray(x) ? x : []))
      .catch(() => undefined);
  }, []);
  const submit = async (e: Event) => {
    e.preventDefault();
    if (!url.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await mediaFrame.player.paste(url.trim());
      setRecords((r) => [res.record, ...r]);
      if (!res.ok) setError(res.record.detail ?? tMedia("media.not_available"));
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : tMedia("media.not_available"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="media-youtube">
      <form class="ui-card media-form" onSubmit={(e) => void submit(e)}>
        <div class="row" style="gap: 8px; flex-wrap: wrap">
          <input class="media-url" type="url" inputMode="url" placeholder={tMedia("media.paste_placeholder")} aria-label={tMedia("media.paste_placeholder")} value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} />
          <Button type="submit" variant="primary" disabled={busy || !url.trim()}>
            {tMedia("media.paste_button")}
          </Button>
        </div>
        {error && <div class="reply-error">{error}</div>}
      </form>
      <PasteHistory records={records} />
    </div>
  );
}
