/**
 * Selten geöffnete Seiten aus dem Startbündel (sim/P0018). Nach dem ersten Bild holt `prefetchViews` sie im Leerlauf
 * nach: dann liegen sie im Cache des Service-Workers, und beim Öffnen ist nichts mehr zu laden.
 */
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Button } from "../shared/ui/index.ts";
import { t, tApp } from "./i18n.ts";

const loaders: Array<() => Promise<unknown>> = [];

export function lazyView<P extends object>(load: () => Promise<ComponentType<P>>) {
  let view: ComponentType<P> | undefined;
  let pending: Promise<void> | undefined;
  const fetchView = () =>
    (pending ??= load().then(
      (loaded) => {
        view = loaded;
      },
      (err: unknown) => {
        pending = undefined; // beim nächsten Öffnen neu versuchen
        throw err;
      },
    ));
  loaders.push(fetchView);

  return function LazyView(props: P) {
    const [state, setState] = useState<"loading" | "ready" | "failed">(view ? "ready" : "loading");
    useEffect(() => {
      // Nach dem Zustand fragen, nicht nach `view`: kommt der Leerlauf-Abruf zwischen Zeichnen und Effekt an,
      // steht noch der Ladehinweis, und nur setState zeichnet neu.
      if (state === "ready") return;
      let active = true;
      void fetchView().then(
        () => { if (active) setState("ready"); },
        () => { if (active) setState("failed"); },
      );
      return () => { active = false; };
    }, []);

    if (view) {
      const View = view;
      return <View {...props} />;
    }
    // Nach einem Update kann der alte Teil fehlen. Neu laden holt auch den neuen Einstieg.
    if (state === "failed") {
      return (
        <div role="alert">
          <p>{tApp("app.page_load_failed")}</p>
          <Button onClick={() => location.reload()}>{tApp("app.page_reload")}</Button>
        </div>
      );
    }
    return <p role="status">{t("common.loading")}</p>;
  };
}

/** Nach dem ersten Bild: alle nachladbaren Seiten im Leerlauf holen. */
export function prefetchViews(): void {
  const run = () => {
    for (const load of loaders) void load().catch(() => undefined);
  };
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 5000 });
  else setTimeout(run, 2000);
}
