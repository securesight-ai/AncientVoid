/**
 * Kleine Hook-Laufzeit für Tier-A-Tests ohne DOM: ersetzt `preact/hooks`, damit ein Hook der
 * application/ direkt aufgerufen werden kann. Zustand und Refs liegen in Slots, Effekte laufen
 * nach `render()` (Abhängigkeiten werden verglichen), Aufräumen läuft beim Neuaufbau und in `unmount()`.
 * Muster: `vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks)`.
 */
type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: (() => void) | void };

let current: Mount<unknown> | null = null;
let contextValue: unknown = null;

class Mount<T> {
  slots: Slot[] = [];
  index = 0;
  pending: (() => void)[] = [];
  result!: T;
  constructor(private readonly body: () => T) {}
  render(): T {
    current = this;
    this.index = 0;
    try {
      this.result = this.body();
    } finally {
      current = null;
    }
    const run = this.pending.splice(0);
    for (const effect of run) effect();
    return this.result;
  }
  unmount(): void {
    for (const slot of this.slots) if (typeof slot.cleanup === "function") slot.cleanup();
  }
}

function slot(): Slot {
  if (!current) throw new Error("Hook außerhalb von renderHook");
  return (current.slots[current.index++] ??= {});
}

const same = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined) =>
  a !== undefined && b !== undefined && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

export const hooks = {
  useState<S>(initial: S | (() => S)) {
    const s = slot();
    if (!("value" in s)) s.value = typeof initial === "function" ? (initial as () => S)() : initial;
    const set = (next: S | ((prev: S) => S)) => {
      s.value = typeof next === "function" ? (next as (prev: S) => S)(s.value as S) : next;
    };
    return [s.value as S, set] as const;
  },
  useRef<T>(initial: T) {
    const s = slot();
    s.value ??= { current: initial };
    return s.value as { current: T };
  },
  useMemo<T>(factory: () => T, deps: readonly unknown[]) {
    const s = slot();
    if (!same(s.deps, deps)) {
      s.value = factory();
      s.deps = deps;
    }
    return s.value as T;
  },
  useCallback<T>(fn: T, deps: readonly unknown[]) {
    return hooks.useMemo(() => fn, deps);
  },
  useEffect(effect: () => (() => void) | void, deps?: readonly unknown[]) {
    const s = slot();
    const mount = current!;
    if (deps !== undefined && same(s.deps, deps)) return;
    s.deps = deps;
    mount.pending.push(() => {
      if (typeof s.cleanup === "function") s.cleanup();
      s.cleanup = effect();
    });
  },
  useLayoutEffect(effect: () => (() => void) | void, deps?: readonly unknown[]) {
    hooks.useEffect(effect, deps);
  },
  useContext: () => contextValue,
};

/** Hook einmal aufbauen; `rerender()` liest den Zustand nach `set…`-Aufrufen neu. `frame` ist der Wert, den `useContext` liefert. */
export function renderHook<T>(body: () => T, frame?: unknown) {
  contextValue = frame ?? null;
  const mount = new Mount(body);
  mount.render();
  return {
    get result(): T {
      return mount.result;
    },
    rerender: () => mount.render(),
    unmount: () => mount.unmount(),
  };
}

/** Wartet, bis ausstehende Promises abgearbeitet sind. */
export const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
