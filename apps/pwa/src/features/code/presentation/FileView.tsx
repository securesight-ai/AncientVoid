import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { CodeFile } from "../application/ports.ts";
import { WINDOW } from "../domain/labels.ts";
import { Button } from "../../../shared/ui/index.ts";
import { IdentityLine } from "./IdentityLine.tsx";
import { tCode } from "../i18n.ts";

export function FileView({
  file,
  line,
  onLine,
  onBack,
  onOpenDiff,
}: {
  file: CodeFile;
  line: number | null;
  onLine: (n: number) => void;
  onBack: () => void;
  onOpenDiff: () => void;
}) {
  const lines = useMemo(() => file.content.split("\n"), [file.content]);
  const total = file.content.endsWith("\n") ? lines.length - 1 : lines.length;
  const [start, setStart] = useState(() => Math.max(1, (line ?? 1) - Math.floor(WINDOW / 2)));
  const end = Math.min(total, start + WINDOW - 1);
  const anchor = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (line && (line < start || line > end)) setStart(Math.max(1, line - Math.floor(WINDOW / 2)));
    anchor.current?.scrollIntoView({ block: "center" });
  }, [line, file.path]);

  return (
    <div class="code-file">
      <div class="code-file-head">
        <Button onClick={onBack}>{tCode("code.back_search")}</Button>
        <div class="code-file-title">
          <strong>{file.path}</strong>
          <span class="dim">
            {file.language} · {total} {tCode("code.lines")}
            {file.blobSha ? ` · ${file.blobSha.slice(0, 8)}` : ""}
          </span>
        </div>
      </div>
      <IdentityLine identity={file.identity} />
      {file.changed && (
        <button type="button" class="code-changed" onClick={onOpenDiff}>
          {tCode("code.changed_session")}
          {file.changed.additions} −{file.changed.deletions} {tCode("code.forward_diff")}
        </button>
      )}
      {file.binary ? (
        <div class="ui-empty">{tCode("code.binary_file")}</div>
      ) : (
        <>
          {start > 1 && (
            <Button onClick={() => setStart(Math.max(1, start - WINDOW))} class="code-more">
              {tCode("code.lines_before")}
            </Button>
          )}
          <ol class="code-lines" start={start}>
            {lines.slice(start - 1, end).map((text, i) => {
              const n = start + i;
              return (
                <li key={n} id={`L${n}`} ref={n === line ? anchor : undefined} class={n === line ? "hit" : ""}>
                  <button type="button" class="ln" aria-label={`Zeile ${n}`} onClick={() => onLine(n)}>
                    {n}
                  </button>
                  <code>{text || " "}</code>
                </li>
              );
            })}
          </ol>
          {end < total && (
            <Button onClick={() => setStart(start + WINDOW)} class="code-more">
              {tCode("code.lines_after")}
            </Button>
          )}
          {file.truncated && <div class="dim">{tCode("code.file_too_big")}</div>}
        </>
      )}
    </div>
  );
}
