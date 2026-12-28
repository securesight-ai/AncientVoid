import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, options, render } from "preact";
import { miniDocument, MiniNode } from "../support/mini-dom.ts";

/** sim/P0018: nachgeladene Seiten. Das Mini-DOM malt nicht, Effekte laufen über diesen Takt. */
(options as { requestAnimationFrame?: (run: () => void) => void }).requestAnimationFrame = (run) => void setTimeout(run, 0);

const { lazyView, prefetchViews } = await import("../../src/app/lazy-view.tsx");

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 15));
const Page = ({ name }: { name: string }) => h("p", null, `Seite ${name}`);

describe("lazyView", () => {
  let root: MiniNode;
  beforeEach(() => {
    vi.stubGlobal("document", miniDocument());
    vi.stubGlobal("window", { requestIdleCallback: (run: () => void) => run() });
    root = new MiniNode("div");
  });
  afterEach(() => {
    render(null, root as unknown as Element);
    vi.unstubAllGlobals();
  });
  const show = (View: (props: { name: string }) => unknown) => render(h(View as never, { name: "A" }), root as unknown as Element);

  it("zeigt erst den Ladehinweis, dann die Seite", async () => {
    const View = lazyView(async () => Page);
    show(View);
    expect(root.textContent).not.toContain("Seite A");
    await settle();
    expect(root.textContent).toContain("Seite A");
  });

  it("zeigt die Seite auch, wenn der Leerlauf-Abruf zwischen Zeichnen und Effekt fertig wird", async () => {
    const View = lazyView(async () => Page);
    show(View);
    prefetchViews(); // fertig, bevor der Effekt läuft
    await settle();
    expect(root.textContent).toContain("Seite A");
  });

  it("zeichnet eine schon geholte Seite sofort", async () => {
    const View = lazyView(async () => Page);
    prefetchViews();
    await settle();
    show(View);
    expect(root.textContent).toContain("Seite A");
  });
});
