import type { ComponentChildren } from "preact";
import { parseMarkdown, sessionFileTarget, type Block, type Inline } from "./markdown.ts";

/**
 * EPIC-P92: Datei-Links der **eigenen** Session (relativer Pfad oder `#/sessions/<id>/datei/…`)
 * werden in-app klickbar — der Kontext liefert Ziel und Öffnen; ohne Kontext bleibt der Quelltext.
 * Genannte Pfade (nackt oder in Backticks, Nutzerwunsch 2026-12-03) folgen derselben Regel.
 */
export interface FileLinkContext {
  sessionId: string;
  hrefFor: (path: string) => string;
  onOpen: (path: string) => void;
}

/** BUG-0067: agent Markdown as Preact nodes — text only, never innerHTML. */
export function Markdown({ text, class: cls, fileLinks }: { text: string; class?: string; fileLinks?: FileLinkContext }) {
  return <div class={`markdown${cls ? ` ${cls}` : ""}`}>{parseMarkdown(text).map((b) => block(b, fileLinks))}</div>;
}

function inline(nodes: Inline[], fileLinks?: FileLinkContext): ComponentChildren {
  return nodes.map((n, i) => {
    switch (n.kind) {
      case "text":
        return n.text;
      case "code":
        return <code key={i}>{n.text}</code>;
      case "file":
        // Ohne Kontext bleibt, was vorher dastand: Text oder Code.
        if (!fileLinks) return n.code ? <code key={i}>{n.text}</code> : n.text;
        return dateiLink(n.path, n.code ? <code>{n.text}</code> : n.text, fileLinks, i);
      case "strong":
        return <strong key={i}>{inline(n.children, fileLinks)}</strong>;
      case "em":
        return <em key={i}>{inline(n.children, fileLinks)}</em>;
      case "del":
        return <del key={i}>{inline(n.children, fileLinks)}</del>;
      case "link": {
        if ("internal" in n) {
          if (!fileLinks) return n.raw;
          const path = sessionFileTarget(n.href, fileLinks);
          if (!path) return n.raw;
          return dateiLink(path, inline(n.children, fileLinks), fileLinks, i);
        }
        return (
          <a key={i} href={n.href} target="_blank" rel="noopener noreferrer nofollow">
            {inline(n.children, fileLinks)}
          </a>
        );
      }
    }
  });
}

/** Ein Tipp bleibt in der App: `href` ist die Datei-Route (kopierbar), der Klick öffnet den Datei-Tab. */
function dateiLink(path: string, children: ComponentChildren, fileLinks: FileLinkContext, key: number) {
  return (
    <a key={key} class="file-link" href={fileLinks.hrefFor(path)} data-testid="file-link" onClick={(e) => { e.preventDefault(); fileLinks.onOpen(path); }}>
      {children}
    </a>
  );
}

function block(b: Block, fileLinks?: FileLinkContext, i = 0): ComponentChildren {
  switch (b.kind) {
    case "heading": {
      // Chat rows are small: # maps to the row's largest step, not a page title.
      const Tag = (["h3", "h3", "h4", "h5", "h6", "h6"] as const)[b.level - 1]!;
      return <Tag key={i}>{inline(b.content, fileLinks)}</Tag>;
    }
    case "paragraph":
      return (
        <p key={i}>
          {b.lines.map((line, j) => (
            <>
              {j > 0 && <br />}
              {inline(line, fileLinks)}
            </>
          ))}
        </p>
      );
    case "code":
      return (
        <pre key={i} class="md-code" data-lang={b.lang || undefined}>
          <code>{b.text}</code>
        </pre>
      );
    case "list": {
      const items = b.items.map((it, j) => (
        <li key={j}>
          {inline(it.content, fileLinks)}
          {it.children.map((c, k) => block(c, fileLinks, k))}
        </li>
      ));
      return b.ordered ? (
        <ol key={i} start={b.start}>
          {items}
        </ol>
      ) : (
        <ul key={i}>{items}</ul>
      );
    }
    case "table":
      return (
        <div key={i} class="md-table">
          <table>
            <thead>
              <tr>
                {b.head.map((c, j) => (
                  <th key={j}>{inline(c, fileLinks)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, j) => (
                <tr key={j}>
                  {r.map((c, k) => (
                    <td key={k}>{inline(c, fileLinks)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "quote":
      return <blockquote key={i}>{b.blocks.map((c, k) => block(c, fileLinks, k))}</blockquote>;
    case "rule":
      return <hr key={i} />;
  }
}
