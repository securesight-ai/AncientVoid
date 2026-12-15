import { useEffect, useState } from "preact/hooks";
import { Chip } from "../../../shared/ui/index.ts";
import type { FilesApi } from "../application/ports.ts";
import { resolveImageSrc } from "../domain/image-src.ts";
import type { MdBlock, MdInline } from "../domain/render-model.ts";
import { tFiles } from "../i18n.ts";

const Inline = ({ items }: { items: MdInline[] }) => (
  <>
    {items.map((i, k) =>
      i.t === "code" ? <code key={k}>{i.text}</code> : i.t === "strong" ? <strong key={k}>{i.text}</strong> : i.t === "em" ? <em key={k}>{i.text}</em> : i.t === "link" ? <a key={k} href={i.href} rel="noopener noreferrer nofollow" target="_blank">{i.text}</a> : <span key={k}>{i.text}</span>,
    )}
  </>
);

/** Ein relatives Bild lädt Bytes und Anzeige erst beim Einhängen (Blob, wird freigegeben). */
function MdImage({ api, target, baseDir, src, alt }: { api: FilesApi; target: string; baseDir: string; src: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [fehler, setFehler] = useState(false);
  const pfad = resolveImageSrc(baseDir, src);
  useEffect(() => {
    if (!pfad) {
      setFehler(true);
      return;
    }
    let lebt = true;
    let gemacht = "";
    api
      .codeRawUrl(target, pfad, "")
      .then((u) => {
        gemacht = u;
        if (lebt) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => {
        if (lebt) setFehler(true);
      });
    return () => {
      lebt = false;
      if (gemacht) URL.revokeObjectURL(gemacht);
    };
  }, [api, target, pfad]);
  if (fehler) return <span class="dim md-img-fehlt">[{alt || src}]</span>;
  return url ? <img class="nb-img md-img" src={url} alt={alt} loading="lazy" decoding="async" data-testid="md-img" /> : <span class="dim">…</span>;
}

export function MdBlockView({ block, bilder }: { block: MdBlock; bilder?: { api: FilesApi; target: string; baseDir: string } }) {
  switch (block.t) {
    case "img":
      return bilder ? <MdImage api={bilder.api} target={bilder.target} baseDir={bilder.baseDir} src={block.src} alt={block.alt} /> : <span class="dim">[{block.alt || block.src}]</span>;
    case "heading": {
      const H = `h${Math.min(block.level + 1, 6)}` as "h2";
      return <H><Inline items={block.inline} /></H>;
    }
    case "para": return <p><Inline items={block.inline} /></p>;
    case "quote": return <blockquote><Inline items={block.inline} /></blockquote>;
    case "rule": return <hr />;
    case "code":
      return (
        block.lang === "mermaid" ? (
          <MermaidBlock source={block.text} />
        ) : (
          <figure class="md-code"><pre><code>{block.text}</code></pre></figure>
        )
      );
    case "list": {
      const L = block.ordered ? "ol" : "ul";
      return <L>{block.items.map((it, k) => <li key={k}><Inline items={it} /></li>)}</L>;
    }
    case "table":
      return (
        <table class="file-table"><thead><tr>{block.head.map((h, k) => <th key={k}>{h}</th>)}</tr></thead><tbody>{block.rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>
      );
  }
}

let mermaidSeq = 0;
/**
 * Mermaid lazy (großer Chunk, nur bei Bedarf), securityLevel „strict“; das SVG wird nie ins DOM gehängt, sondern als
 * passives <img> (Blob) gezeigt — keine Skripte, keine Event-Handler. Fehler/Ablehnung → Quelltext mit Grund.
 */
export function MermaidBlock({ source }: { source: string }) {
  const [state, setState] = useState<{ url: string } | { error: string } | null>(null);
  const [showSource, setShowSource] = useState(false);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    setState(null);
    if (source.length > 100_000) {
      setState({ error: "Diagramm-Quelltext größer als 100 000 Zeichen — nicht gerendert." });
      return;
    }
    import("mermaid")
      .then(async (m) => {
        m.default.initialize({ startOnLoad: false, securityLevel: "strict", theme: "dark" });
        const { svg } = await m.default.render(`mmd-${++mermaidSeq}`, source);
        made = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
        if (alive) setState({ url: made });
      })
      .catch((err) => alive && setState({ error: err instanceof Error ? err.message.split("\n")[0]! : "Diagramm nicht renderbar" }));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [source]);
  return (
    <figure class="md-code" data-testid="mermaid-block">
      {state && "error" in state && <div class="dim" role="status">{tFiles("files.mermaid_not_rendered")} {state.error} {tFiles("files.source_code")}</div>}
      {!state && <figcaption class="dim">{tFiles("files.mermaid_rendering")}</figcaption>}
      {state && "url" in state && !showSource && <img class="file-media" data-testid="mermaid-img" src={state.url} alt={tFiles("files.mermaid_diagram")} />}
      {(showSource || !state || "error" in state) && <pre><code>{source}</code></pre>}
      {state && "url" in state && <Chip onClick={() => setShowSource(!showSource)}>{showSource ? "Diagramm" : "Quelltext"}</Chip>}
    </figure>
  );
}
