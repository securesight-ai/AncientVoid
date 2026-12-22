import { t } from "../../../shared/i18n/index.ts";
import type { FileMeta } from "@ancientvoid/contracts";
import { EmptyState } from "../../../shared/ui/index.ts";
import type { FilesApi } from "../application/ports.ts";
import { useArchiveListing, useOfficeDocument, useRawUrl } from "../application/use-file-loaders.ts";
import { formatBytes } from "../domain/files-model.ts";
import { tFiles } from "../i18n.ts";

export function SvgView({ api, target, meta }: { api: FilesApi; target: string; meta: FileMeta }) {
  const { url, error } = useRawUrl(api, target, meta.path, meta.revision);
  if (error) return <div class="files-error" role="alert">{error}</div>;
  // <img> führt keine Skripte aus, auch nicht in SVG.
  return url ? <img class="file-media" src={url} alt={meta.path} data-testid="svg-view" /> : <EmptyState text={t("common.loading")} />;
}

export function ArchiveView({ api, target, meta }: { api: FilesApi; target: string; meta: FileMeta }) {
  const res = useArchiveListing(api, target, meta);
  if (!res) return <EmptyState text={t("common.loading")} />;
  if ("error" in res) return <div class="files-error" role="status">{res.error} {tFiles("files.hex_original_quote")}</div>;
  return (
    <div class="archive-view" data-testid="archive-view">
      <div class="dim file-note">{tFiles("files.toc_no_unpacking")} {res.total} {tFiles("files.entries")}{res.truncated ? " (Liste gekürzt)" : ""}.</div>
      <table class="file-table"><thead><tr><th>{t("composer.name")}</th><th>{tFiles("files.size")}</th><th>{tFiles("files.packed")}</th></tr></thead><tbody>
        {res.entries.map((e, k) => <tr key={k}><td class="mono">{e.name}{e.encrypted ? " 🔒" : ""}</td><td>{e.directory ? "" : formatBytes(e.size)}</td><td>{e.directory ? "" : formatBytes(e.compressedSize)}</td></tr>)}
      </tbody></table>
    </div>
  );
}

export function OfficeView({ api, target, meta }: { api: FilesApi; target: string; meta: FileMeta }) {
  const res = useOfficeDocument(api, target, meta);
  if (!res) return <EmptyState text={t("common.loading")} />;
  if ("error" in res) return <div class="files-error" role="status">{res.error} {tFiles("files.hex_original_quote")}</div>;
  return (
    <div class="office-view" data-testid="office-view">
      <div class="dim file-note">{res.note}</div>
      {res.sheets && res.sheets.length > 0
        ? res.sheets.map((sheet, k) => {
            const breite = Math.max(1, ...sheet.rows.map((x) => x.length));
            return (
              <section key={k} data-testid="sheet-view">
                <h3>{sheet.name}</h3>
                <div class="file-table-wrap">
                  <table class="file-table">
                    <tbody>
                      {sheet.rows.map((row, r) => (
                        <tr key={r}>
                          {Array.from({ length: breite }, (_, c) => (
                            <td key={c}>{row[c] ?? ""}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sheet.truncated ? <div class="dim">{tFiles("files.sheet_truncated")}</div> : null}
                </div>
              </section>
            );
          })
        : res.sections.map((s, k) => (
            <section key={k}>
              <h3>{s.title}</h3>
              <pre class="nb-out">{s.text}</pre>
            </section>
          ))}
    </div>
  );
}
