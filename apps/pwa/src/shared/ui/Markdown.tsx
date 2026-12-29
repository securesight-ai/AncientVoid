import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { parseMarkdown, sessionAttachmentTarget, sessionFileTarget, takeableCommand, type Block, type Inline } from "./markdown.ts";

/**
 * EPIC-P92: Datei-Links der **eigenen** Session (relativer Pfad oder `#/sessions/<id>/datei/…`)
 * werden in-app klickbar — der Kontext liefert Ziel und Öffnen; ohne Kontext bleibt der Quelltext.
 * Genannte Pfade (nackt oder in Backticks, Nutzerwunsch 2026-12-03) folgen derselben Regel.
 */
export interface FileLinkContext {
  sessionId: string;
  hrefFor: (path: string) => string;
  onOpen: (path: string) => void;
  /**
   * BUG-0443: Objekt-URL für ein Bild der eigenen Session (Bytes kommen erst, wenn das Bild sichtbar
   * wird — K2). Fehlt der Lieferant oder schlägt der Abruf fehl, bleibt aus dem Bild ein Dateilink.
   */
  imageSrc?: (path: string) => Promise<string | null>;
  /** BUG-0443: Objekt-URL für einen Anhang dieser Session (`#/sessions/<id>/anhang/<attachmentId>`). */
  anhangSrc?: (attachmentId: string) => Promise<string | null>;
  /** Eigene Darstellung eines geladenen Bilds; `path` ist null bei einem Anhang. Ohne sie steht das Bild einfach da. */
  renderImage?: (image: { url: string; path: string | null; alt: string }) => ComponentChildren;
}

/**
 * EPIC-P126 (ADR-0168): „Übernehmen“ an einem Code-Block, der ein Befehl ist. `take` legt den
 * Befehl nur ins Feld — ausgeführt wird erst, was die Person sendet (PRD §8.5).
 */
export interface TakeCommand {
  label: string;
  take: (command: string) => void;
}

/** BUG-0067: agent Markdown as Preact nodes — text only, never innerHTML. */
export function Markdown({ text, class: cls, fileLinks, takeCommand }: { text: string; class?: string; fileLinks?: FileLinkContext; takeCommand?: TakeCommand }) {
  return <div class={`markdown${cls ? ` ${cls}` : ""}`}>{parseMarkdown(text).map((b) => block(b, fileLinks, 0, takeCommand))}</div>;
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
      case "image":
        return bildNode(n, fileLinks, i);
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
        const video = videoTarget(n.href);
        if (video !== null) return <VideoCard key={i} id={video} label={linkText(n.children)} />;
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

/**
 * BUG-0443: `![Alt](pfad)` als Bild der eigenen Session. Geladen wird nur, was der Kontext auflöst
 * (relativ zum Arbeitsordner oder `#/sessions/<id>/datei/…`); alles andere — externe URLs, absolute
 * Pfade, `javascript:` — bleibt Text. Ein Bild, das weg ist, meldet sich als Dateilink statt als
 * roher 404.
 */
function bildNode(n: { alt: string; src: string }, fileLinks: FileLinkContext | undefined, key: number): ComponentChildren {
  if (!fileLinks) return <span class="md-bild-ohne-bild" key={key}>{n.alt || n.src}</span>;
  const anhang = sessionAttachmentTarget(n.src, fileLinks);
  if (anhang) {
    if (!fileLinks.anhangSrc) return <span class="md-bild-ohne-bild" key={key}>{n.alt || n.src}</span>;
    return <Bild key={key} ziel={anhang} anzeige={n.alt || anhang} anhang alt={n.alt} fileLinks={fileLinks} liefere={fileLinks.anhangSrc} />;
  }
  const pfad = sessionFileTarget(n.src, fileLinks);
  if (!pfad || !fileLinks.imageSrc) return <span class="md-bild-ohne-bild" key={key}>{n.alt || n.src}</span>;
  return <Bild key={key} ziel={pfad} anzeige={pfad} alt={n.alt} fileLinks={fileLinks} liefere={fileLinks.imageSrc} />;
}

function Bild({ ziel, anzeige, anhang, alt, fileLinks, liefere }: { ziel: string; anzeige: string; anhang?: boolean; alt: string; fileLinks: FileLinkContext; liefere: (ziel: string) => Promise<string | null> }) {
  const halt = useRef<HTMLSpanElement>(null);
  const hol = useRef(liefere);
  hol.current = liefere;
  const [url, setUrl] = useState<string | null>(null);
  const [fehler, setFehler] = useState(false);
  useEffect(() => {
    let lebt = true;
    const lade = async (): Promise<void> => {
      try {
        const neu = await hol.current(ziel);
        if (!lebt) {
          if (neu) URL.revokeObjectURL(neu);
          return;
        }
        if (neu) setUrl(neu);
        else setFehler(true);
      } catch {
        if (lebt) setFehler(true);
      }
    };
    const el = halt.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      void lade();
      return () => { lebt = false; };
    }
    const beobachter = new IntersectionObserver((einträge) => {
      if (einträge.some((e) => e.isIntersecting)) {
        beobachter.disconnect();
        void lade();
      }
    });
    beobachter.observe(el);
    return () => { lebt = false; beobachter.disconnect(); };
  }, [ziel]);
  if (url && fileLinks.renderImage) return <>{fileLinks.renderImage({ url, path: anhang ? null : ziel, alt })}</>;
  if (url) return <img class="md-bild" src={url} alt={alt} loading="lazy" decoding="async" data-testid="md-image" />;
  if (fehler) {
    const hinweis = <span>⚠︎ {alt || anzeige}</span>;
    return (
      <span class="md-bild-fehler" data-testid="md-image-fehler">
        {anhang ? hinweis : dateiLink(anzeige, hinweis, fileLinks, 0)}
      </span>
    );
  }
  return <span ref={halt} class="md-bild-platzhalter" aria-hidden="true">{alt || "…"}</span>;
}

function block(b: Block, fileLinks?: FileLinkContext, i = 0, takeCommand?: TakeCommand): ComponentChildren {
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
    case "code": {
      const command = takeCommand ? takeableCommand(b) : null;
      // Nur mit Knopf bekommt der Block einen Rahmen — sonst steht er da wie bisher.
      if (!takeCommand || command === null) {
        return (
          <pre key={i} class="md-code" data-lang={b.lang || undefined}>
            <code>{b.text}</code>
          </pre>
        );
      }
      return (
        <div key={i} class="md-code-block">
          <button type="button" class="link-btn" data-testid="take-command" onClick={() => takeCommand.take(command)}>
            {takeCommand.label}
          </button>
          <pre class="md-code" data-lang={b.lang || undefined}>
            <code>{b.text}</code>
          </pre>
        </div>
      );
    }
    case "list": {
      const items = b.items.map((it, j) => (
        <li key={j}>
          {inline(it.content, fileLinks)}
          {it.children.map((c, k) => block(c, fileLinks, k, takeCommand))}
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
      return <blockquote key={i}>{b.blocks.map((c, k) => block(c, fileLinks, k, takeCommand))}</blockquote>;
    case "rule":
      return <hr key={i} />;
  }
}

/**
 * Eine angesprochene Video-Adresse (YouTube: normal, Kurzlink, Einbettung) wird zur Karte.
 * Mehr als diese eine Quelle wird nicht angerührt — andere Links bleiben Links.
 */
function videoTarget(href: string): string | null {
  try {
    const url = new URL(href);
    const host = url.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return /^\/[\w-]{6,}$/.test(url.pathname) ? url.pathname.slice(1) : null;
    if (host !== "youtube.com" && host !== "youtube-nocookie.com" && !host.endsWith(".youtube.com")) return null;
    const param = url.searchParams.get("v");
    if (param && /^[\w-]{6,}$/.test(param)) return param;
    const kurz = /^\/(shorts|embed|live)\/([\w-]{6,})/.exec(url.pathname);
    return kurz ? kurz[2] : null;
  } catch {
    return null;
  }
}

function linkText(nodes: Inline[]): string {
  return nodes.map((n) => (n.kind === "text" ? n.text : n.kind === "link" ? linkText(n.children) : "")).join("").trim();
}

/**
 * Erst der Knopf, dann der Spieler: die Video-Adresse wird erst geladen, wenn jemand sie
 * haben will (kein stiller Drittanbieter-Ladevorgang in einer Antwort).
 */
function VideoCard({ id, label }: { id: string; label: string }) {
  const [offen, setOffen] = useState(false);
  const adresse = `https://www.youtube-nocookie.com/embed/${id}`;
  const text = label === "" ? id : label;
  if (!offen) {
    return (
      <a
        class="md-video"
        href={adresse}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="md-video"
        onClick={(e) => {
          e.preventDefault();
          setOffen(true);
        }}
      >
        <span class="md-video-zeichen" aria-hidden="true" />
        <span class="md-video-text">{text}</span>
      </a>
    );
  }
  return (
    <iframe
      class="md-video-spieler"
      src={adresse}
      title={text}
      loading="lazy"
      allow="accelerometer; encrypted-media; picture-in-picture"
      allowFullScreen
      data-testid="md-video-player"
    />
  );
}
