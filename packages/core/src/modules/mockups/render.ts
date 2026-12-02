import { readFile } from "node:fs/promises";
import { dirname, posix } from "node:path";
import { MOCKUP_FILE_MAX_BYTES, MockupError, resolveMockupFile } from "./store.ts";

/**
 * EPIC-P99 (ADR-0144 §5): Ein Entwurf wird als **eine selbstenthaltene** HTML-Datei ausgeliefert —
 * `_kit/`-Stile, Skripte (nur interaktiv) und lokale Bilder werden eingebettet, eine CSP ohne Netz
 * wird vorangestellt. Die PWA zeigt sie per `srcdoc` in einer Sandbox (Bearer-Token bleibt außerhalb).
 */
const IMG_BUDGET_BYTES = 1024 * 1024;
const IMG_TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml" };

export function mockupCsp(interactive: boolean): string {
  return ["default-src 'none'", "style-src 'unsafe-inline'", "img-src data:", "font-src data:", interactive ? "script-src 'unsafe-inline'" : "script-src 'none'", "base-uri about:", "form-action 'none'", "frame-ancestors 'self'"].join("; ");
}

export interface RenderedMockup {
  html: string;
  /** Verweise, die nicht eingebettet werden konnten (nie still verschluckt, Regel 6). */
  unresolved: string[];
}

const isLocal = (ref: string): boolean => ref.length > 0 && !/^([a-z][a-z0-9+.-]*:|\/\/|#|data:)/i.test(ref);

function stripUrlSuffix(ref: string): string {
  return ref.replace(/[?#].*$/, "");
}

export async function renderMockupHtml(root: string, rel: string, interactive: boolean): Promise<RenderedMockup> {
  const file = await resolveMockupFile(root, rel);
  if (!file.type.startsWith("text/html")) throw new MockupError("invalid", "Nur HTML-Dateien werden gerendert");
  let html = await readFile(file.abs, "utf8");
  const unresolved: string[] = [];
  let imgBytes = 0;
  const here = dirname(rel);

  const target = (ref: string): string => posix.normalize(posix.join(here, stripUrlSuffix(ref)));
  const load = async (ref: string): Promise<{ buf: Buffer; type: string } | null> => {
    try {
      const r = await resolveMockupFile(root, target(ref));
      return { buf: await readFile(r.abs), type: r.type };
    } catch {
      unresolved.push(ref.slice(0, 200));
      return null;
    }
  };
  const replaceAsync = async (re: RegExp, fn: (m: RegExpMatchArray) => Promise<string>): Promise<void> => {
    const matches = [...html.matchAll(re)];
    const parts: string[] = [];
    let last = 0;
    for (const m of matches) {
      parts.push(html.slice(last, m.index), await fn(m));
      last = m.index! + m[0].length;
    }
    parts.push(html.slice(last));
    html = parts.join("");
  };

  // <link rel="stylesheet" href="…"> → <style>
  await replaceAsync(/<link\b[^>]*>/gi, async (m) => {
    const tag = m[0];
    if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    const href = /href\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    if (!href || !isLocal(href)) return tag;
    const r = await load(href);
    return r && r.type.startsWith("text/css") ? `<style data-from="${href.replace(/[^\w./-]/g, "")}">${r.buf.toString("utf8").replace(/<\/style/gi, "<\\/style")}</style>` : tag;
  });
  // <script src="…"> → inline, nur im Prototyp-Modus
  await replaceAsync(/<script\b[^>]*\bsrc\s*=\s*["']([^"']*)["'][^>]*>\s*<\/script>/gi, async (m) => {
    const src = m[1]!;
    if (!isLocal(src)) return m[0];
    if (!interactive) {
      unresolved.push(`${src.slice(0, 200)} (Skripte nur mit interactive)`);
      return "";
    }
    const r = await load(src);
    return r && r.type.startsWith("text/javascript") ? `<script>${r.buf.toString("utf8").replace(/<\/script/gi, "<\\/script")}</script>` : m[0];
  });
  // <img src="…"> → data:
  await replaceAsync(/<img\b[^>]*\bsrc\s*=\s*["']([^"']*)["'][^>]*>/gi, async (m) => {
    const src = m[1]!;
    if (!isLocal(src)) return m[0];
    const r = await load(src);
    if (!r) return m[0];
    imgBytes += r.buf.length;
    if (imgBytes > IMG_BUDGET_BYTES || r.buf.length > MOCKUP_FILE_MAX_BYTES) {
      unresolved.push(`${src.slice(0, 200)} (Bildbudget überschritten)`);
      return m[0];
    }
    const type = IMG_TYPES[posix.extname(stripUrlSuffix(src)).toLowerCase()] ?? r.type;
    return m[0].replace(src, `data:${type};base64,${r.buf.toString("base64")}`);
  });

  // Ohne eigene Basis lösen `#`-Links gegen die URL der PWA auf und laden diese ins Iframe — `about:srcdoc` hält sie im Dokument.
  // Navigation sperren: Links nach außen und Weiterleitungen (die Sandbox verhindert Top-Navigation, nicht die des Iframes selbst).
  html = html.replace(/<a\b[^>]*>/gi, (tag) =>
    tag.replace(/\bhref\s*=\s*(["'])(.*?)\1/i, (whole, _q: string, value: string) => {
      const v = value.trim();
      if (v === "" || v.startsWith("#")) return whole;
      unresolved.push(`${v.slice(0, 200)} (Link gesperrt)`);
      return `href="#" data-blocked-href="${v.replace(/[^\w./:?=&%#-]/g, "").slice(0, 200)}"`;
    }),
  );
  html = html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh[^>]*>/gi, "");

  const meta = `<meta http-equiv="Content-Security-Policy" content="${mockupCsp(interactive)}"><base href="about:srcdoc">`;
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => `${h}${meta}`) : `<!doctype html><html><head>${meta}</head><body>${html}</body></html>`;
  return { html, unresolved };
}
