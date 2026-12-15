import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { FileMeta } from "@ancientvoid/contracts";
import { Button, Chip, EmptyState } from "../../../shared/ui/index.ts";
import type { FilesApi } from "../application/ports.ts";
import { BLOB_MAX_BYTES, HEX_PAGE_BYTES, formatBytes, hexRows } from "../domain/files-model.ts";
import { tFiles } from "../i18n.ts";

function useRevisionGuard(onStale: () => void) {
  return (err: unknown): string => {
    const message = err instanceof Error ? err.message : "Lesen fehlgeschlagen";
    if (/geändert/.test(message)) onStale();
    return message;
  };
}

function Pager({ offset, length, total, hasPrev, hasNext, onPrev, onNext, onJump }: { offset: number; length: number; total: number; hasPrev: boolean; hasNext: boolean; onPrev: () => void; onNext: () => void; onJump: (byte: number) => void }) {
  const [jump, setJump] = useState("");
  return (
    <div class="file-pager">
      <Button disabled={!hasPrev} onClick={onPrev} aria-label={tFiles("files.prev_section")}>‹</Button>
      <span class="dim" data-testid="file-pager-range">
        {tFiles("files.bytes")} {offset.toLocaleString("de-DE")}–{(offset + length).toLocaleString("de-DE")} {t("common.word_of")} {total.toLocaleString("de-DE")}
        {!hasNext && " · Ende"}
      </span>
      <Button disabled={!hasNext} onClick={onNext} aria-label={tFiles("files.next_section")}>›</Button>
      <input
        class="file-pager-jump"
        inputMode="numeric"
        placeholder={tFiles("files.byte_offset")}
        aria-label={tFiles("files.jump_byte")}
        value={jump}
        onInput={(e) => setJump((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && /^\d+$/.test(jump)) onJump(Math.min(Number(jump), Math.max(total - 1, 0)));
        }}
      />
    </div>
  );
}

export function HexPages({ api, target, meta, onStale }: { api: FilesApi; target: string; meta: FileMeta; onStale: () => void }) {
  const [at, setAt] = useState(0);
  const [rows, setRows] = useState<{ offset: string; hex: string; ascii: string }[] | null>(null);
  const [len, setLen] = useState(0);
  const [error, setError] = useState("");
  const guard = useRevisionGuard(onStale);
  useEffect(() => {
    let alive = true;
    setError("");
    api
      .codeRange(target, meta.path, { offset: at, length: HEX_PAGE_BYTES, rev: meta.revision, as: "bytes" })
      .then((r) => {
        if (!alive) return;
        setLen(r.length);
        setRows(hexRows(r.base64 ?? "", r.offset));
      })
      .catch((err) => alive && setError(guard(err)));
    return () => {
      alive = false;
    };
  }, [target, meta.path, meta.revision, at]);
  if (error) return <div class="files-error" role="alert">{error}</div>;
  if (meta.bytes === 0) return <EmptyState text={tFiles("files.empty_file")} />;
  if (!rows) return <EmptyState text={t("common.loading")} />;
  return (
    <>
      <Pager
        offset={at}
        length={len}
        total={meta.bytes}
        hasPrev={at > 0}
        hasNext={at + len < meta.bytes}
        onPrev={() => setAt(Math.max(at - HEX_PAGE_BYTES, 0))}
        onNext={() => setAt(at + len)}
        onJump={(byte) => setAt(byte - (byte % 16))}
      />
      <pre class="file-hex mono" data-testid="file-hex">{rows.map((r) => `${r.offset}  ${r.hex.padEnd(47)}  ${r.ascii}`).join("\n")}</pre>
    </>
  );
}

export function MediaPreview({ api, target, meta, onUnplayable }: { api: FilesApi; target: string; meta: FileMeta; onUnplayable: () => void }) {
  const [playError, setPlayError] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const tooBig = meta.bytes > BLOB_MAX_BYTES;
  useEffect(() => {
    if (tooBig) return;
    let alive = true;
    let made: string | null = null;
    api
      .codeRawUrl(target, meta.path, meta.revision)
      .then((u) => {
        made = u;
        if (alive) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch((err) => alive && setError(err instanceof Error ? err.message : "Vorschau fehlgeschlagen"));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [target, meta.path, meta.revision]);
  if (tooBig) return <div class="files-error" role="status">{formatBytes(meta.bytes)} {tFiles("files.too_large_preview")} {formatBytes(BLOB_MAX_BYTES)}{tFiles("files.hex_reads_to2")}</div>;
  if (error) return <div class="files-error" role="alert">{error} {tFiles("files.hex_original")}</div>;
  if (!url) return <EmptyState text={t("common.loading")} />;
  if (playError) {
    return (
      <div class="files-error" role="status">
        {tFiles("files.codec_missing")}{" "}
        <Button onClick={onUnplayable}>{tFiles("files.open_hex")}</Button>
      </div>
    );
  }
  // Passiv: <img>/<audio>/<video> führen keine Skripte aus; PDF nur im sandboxed iframe ohne Rechte.
  if (meta.family === "image") return <img class="file-media" src={url} alt={meta.path} onError={() => setPlayError(true)} />;
  if (meta.family === "audio") return <audio class="file-media" src={url} controls onError={() => setPlayError(true)} />;
  if (meta.family === "video") return <video class="file-media" src={url} controls onError={() => setPlayError(true)} />;
  // PDF braucht einen eingebauten Viewer; ohne ihn bleibt der Download (kein stilles Leerfeld).
  if (typeof navigator !== "undefined" && navigator.pdfViewerEnabled === false) {
    return <div class="files-error" role="status">{tFiles("files.no_inline_pdf")}</div>;
  }
  return <iframe class="file-pdf" title={meta.path} src={url} sandbox="" />;
}

export function DownloadButton({ api, target, meta, name }: { api: FilesApi; target: string; meta: FileMeta; name: string }) {
  const [busy, setBusy] = useState(false);
  if (meta.bytes > BLOB_MAX_BYTES * 4) return <span class="dim" title={tFiles("files.too_big_hex")}>{tFiles("files.no_download")}</span>;
  return (
    <Chip
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const url = await api.codeRawUrl(target, meta.path, meta.revision);
          const a = document.createElement("a");
          a.href = url;
          a.download = name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
        } finally {
          setBusy(false);
        }
      }}
    >
      {tFiles("files.download")}
    </Chip>
  );
}
