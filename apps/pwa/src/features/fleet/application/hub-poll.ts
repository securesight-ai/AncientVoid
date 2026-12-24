import { subscribeFreshness } from "../../../shared/session/freshness.ts";
import { createPollLoop, SUPERSEDED } from "./poll-loop.ts";

/** Takt, solange etwas nicht stimmt: ein Ausfall und sein Ende sollen zügig feststehen. */
const ACTIVE_MS = 3000;
/** Verdecktes Fenster: nur noch gelegentlich. Meldungen und Töne hat die Glocke in ihrem eigenen Takt. */
const HIDDEN_MS = 30_000;
const ADAPTERS_MS = 30_000;
const ADAPTERS_HIDDEN_MS = 300_000;
/** Ein hängender Abruf zählt danach als Fehlschlag; so lange steht „verbinde neu“ höchstens. */
const DEADLINE_MS = 6000;
/** BUG-0045: erst zwei Fehlschläge in Folge sind ein Ausfall — und nie zwei Schlag auf Schlag beim Aufwachen. */
const MISSES_FOR_OUTAGE = 2;
const MIN_OUTAGE_MS = 2500;
/** So lange dreht die Anzeige mindestens; ein sofort scheiternder Versuch sähe sonst aus wie ein toter Knopf. */
const MIN_RETRY_MS = 700;

/** Was der Abruf von den Antworten wissen muss; die vollen Formen kennt die Shell. */
export interface HubShapes {
  host: unknown;
  session: unknown;
  approval: { sessionId: string; tool?: { questions?: readonly unknown[] } };
  adapter: { id: string };
  usage: { supported: boolean };
}
interface Stamped<T> {
  data: T;
  /** Gesetzt, wenn der Service Worker eine gespeicherte Antwort nachgespielt hat (K10). */
  cachedAt: string | null;
}

export interface HubPollApi<T extends HubShapes> {
  fleet(init: RequestInit): Promise<Stamped<{ hosts: T["host"][]; sessions: T["session"][] }>>;
  sessions(init: RequestInit): Promise<Stamped<T["session"][]>>;
  approvals(init: RequestInit): Promise<T["approval"][]>;
  adapters(init: RequestInit): Promise<T["adapter"][]>;
  usage(adapterId: string, init: RequestInit): Promise<T["usage"]>;
}

/** Der Teil des Hub-Stands der Shell, den der Abruf liest und füllt. */
interface HubSnapshot<T extends HubShapes> {
  connection: "connected" | "reconnecting" | "disconnected";
  error: string;
  lastOkAt: number | null;
  loaded: boolean;
  sessions: T["session"][];
  hosts: T["host"][];
  approvals: T["approval"][];
  pendingApprovals: number;
  questionSessions: string[];
  adapters: T["adapter"][];
  usage: Record<string, T["usage"]>;
}

export interface HubPollDeps<T extends HubShapes> {
  api: HubPollApi<T>;
  status: { get(): HubSnapshot<T>; publish(next: Partial<HubSnapshot<T>>): void; reset(): void };
  /** Kam die Antwort gar nicht vom Hub (kein Netz, Proxy, Service Worker)? */
  isUnreachable(err: unknown): boolean;
  /** Der Hub hat gerade frisch geantwortet. */
  noteContact(): void;
  /** Die Verbindung steht wieder. */
  onRecovered(): void;
}

/** Was ein Anzeigeort braucht: den Takt und ob er Adapter samt Kontingent zeigt. */
export interface HubInterest {
  everyMs: number;
  adapters: boolean;
}

const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
const messageOf = (err: unknown) => (err instanceof Error ? err.message : "load failed");

/**
 * Der eine Abruf der Shell und der eine Ort, der über die Verbindung entscheidet. Beleg für „verbunden“ ist
 * jede frische Hub-Antwort, gleich von welchem Abruf (freshness.ts); eine gespeicherte Antwort ist keiner.
 */
export function createHubPoll<T extends HubShapes>({ api, status, isUnreachable, noteContact, onRecovered }: HubPollDeps<T>) {
  const interests = new Set<HubInterest>();
  let misses = 0;
  let firstMissAt = 0;
  let dataFailures = 0;
  let liveAt = 0;
  let fleetSeen = false;
  /** Der letzte Flotten-Abruf scheiterte: bis er wieder gelingt, wird zügig nachgefragt. */
  let fleetFailing = false;
  let adaptersAt = 0;
  let retrying: Promise<void> | null = null;
  let offs: (() => void)[] = [];

  const connection = () => status.get().connection;

  const noteLive = () => {
    liveAt = Date.now();
    misses = 0;
    noteContact();
    // Während „verbinde neu“ entscheidet der Versuch selbst am Ende.
    if (retrying || connection() === "connected") return;
    status.publish({ connection: "connected" });
    recovered();
  };
  const recovered = () => {
    onRecovered();
    void fleet.now();
    void approvals.now();
    void adapters.now();
  };
  const dataFailed = (message: string) => {
    dataFailures += 1;
    if (dataFailures >= MISSES_FOR_OUTAGE) status.publish({ error: message });
  };
  const missed = (startedAt: number, message: string) => {
    fleetFailing = true;
    // Ein anderer Abruf kam in derselben Zeit durch: der Hub ist da, nur diese Antwort fehlt.
    if (liveAt >= startedAt) return dataFailed(message);
    // Verdeckt friert das System Abrufe ein — das sagt nichts über den Hub.
    if (hidden()) return;
    misses += 1;
    if (misses === 1) firstMissAt = Date.now();
    if (retrying || misses < MISSES_FOR_OUTAGE || Date.now() - firstMissAt < MIN_OUTAGE_MS) return;
    status.publish({ connection: "disconnected", error: "" });
  };

  const loadFleet = async (signal: AbortSignal) => {
    const startedAt = Date.now();
    try {
      const { data, cachedAt } = await api.fleet({ signal }).catch(async (err: unknown) => {
        // An older hub has no /api/fleet — its own list is the whole fleet.
        if ((err as { status?: unknown } | null)?.status !== 404) throw err;
        const own = await api.sessions({ signal });
        return { data: { hosts: [], sessions: own.data }, cachedAt: own.cachedAt };
      });
      if (signal.reason === SUPERSEDED) return;
      if (cachedAt) {
        const at = Date.parse(cachedAt);
        if (!fleetSeen) status.publish({ sessions: data.sessions, hosts: data.hosts, loaded: true });
        if (status.get().lastOkAt === null && Number.isFinite(at)) status.publish({ lastOkAt: at });
        fleetSeen = true;
        return missed(startedAt, "offline");
      }
      fleetSeen = true;
      fleetFailing = false;
      dataFailures = 0;
      noteLive();
      status.publish({ error: "", lastOkAt: Date.now(), sessions: data.sessions, hosts: data.hosts, loaded: true });
    } catch (err) {
      if (signal.reason === SUPERSEDED) return;
      if (isUnreachable(err)) return missed(startedAt, messageOf(err));
      noteLive();
      dataFailed(messageOf(err));
    }
  };

  const publishApprovals = (list: T["approval"][]) =>
    status.publish({
      approvals: list,
      pendingApprovals: list.length,
      questionSessions: list.filter((p) => (p.tool?.questions?.length ?? 0) > 0).map((p) => p.sessionId),
    });
  const loadApprovals = async (signal: AbortSignal) => {
    try {
      const list = await api.approvals({ signal });
      if (signal.reason !== SUPERSEDED) publishApprovals(list);
    } catch (err) {
      // 501: dieser Hub hat keine Freigaben — echte 0. Sonst den letzten Stand behalten.
      if (err instanceof Error && ((err as { status?: unknown }).status === 501 || /^501|not configured/.test(err.message))) publishApprovals([]);
    }
  };

  // T1.5-3/ADR-0004: ein Kontingent-Stand je Adapter. Fehlt einer, bleibt sein letzter Wert — keine Aussage über den Hub.
  const loadAdapters = async (signal: AbortSignal) => {
    if (![...interests].some((i) => i.adapters)) return;
    const list = await api.adapters({ signal });
    if (signal.reason === SUPERSEDED) return;
    adaptersAt = Date.now();
    status.publish({ adapters: list });
    const known = status.get().usage;
    // „Kennt kein Kontingent“ ist eine Eigenschaft des Adapters und ändert sich nicht.
    const asked = list.filter((a) => known[a.id]?.supported !== false);
    const answers = await Promise.allSettled(asked.map(async (a) => [a.id, await api.usage(a.id, { signal })] as const));
    if (signal.reason === SUPERSEDED) return;
    const fresh = answers.flatMap((a) => (a.status === "fulfilled" ? [a.value] : []));
    status.publish({ usage: { ...status.get().usage, ...Object.fromEntries(fresh) } });
  };

  const pace = () => {
    if (hidden()) return HIDDEN_MS;
    if (fleetFailing || connection() !== "connected") return ACTIVE_MS;
    return Math.min(...[...interests].map((i) => i.everyMs));
  };
  const fleet = createPollLoop(loadFleet, pace, DEADLINE_MS);
  const approvals = createPollLoop(loadApprovals, pace, DEADLINE_MS);
  const adapters = createPollLoop(loadAdapters, () => (hidden() ? ADAPTERS_HIDDEN_MS : adaptersAt === 0 ? ACTIVE_MS : ADAPTERS_MS), 15_000);

  /** Sofort neu verbinden (Klick, Rückkehr in die App, Netz wieder da) und das Ergebnis zeigen. */
  const retry = (): Promise<void> => {
    if (retrying) return retrying;
    if (connection() === "connected") return Promise.all([fleet.restart(), approvals.restart()]).then(() => undefined);
    const startedAt = Date.now();
    status.publish({ connection: "reconnecting" });
    retrying = Promise.all([fleet.restart(), approvals.restart(), new Promise((done) => setTimeout(done, MIN_RETRY_MS))]).then(() => {
      retrying = null;
      if (interests.size === 0) return;
      const ok = liveAt >= startedAt;
      status.publish({ connection: ok ? "connected" : "disconnected" });
      if (ok) recovered();
    });
    return retrying;
  };

  const wake = () => {
    if (hidden() || retrying) return;
    // Was vor dem Schlaf scheiterte, sagt nichts über jetzt.
    misses = 0;
    void retry();
  };

  const listen = () => {
    offs.push(subscribeFreshness((next) => next.kind === "fresh" && noteLive()));
    if (typeof document === "undefined") return;
    const probe = () => void fleet.restart();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("offline", probe);
    offs.push(() => {
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("offline", probe);
    });
  };

  return {
    retry,
    /** Nach einer Entscheidung: der laufende Abruf kennt sie womöglich noch nicht. Während eines Verbindungsversuchs erst
     *  danach — ein Abbruch mittendrin liefe dem Versuch davon und ließe ihn wie einen Fehlschlag enden. */
    refresh(): void {
      const refreshNow = () => {
        void approvals.restart();
        void fleet.restart();
      };
      if (retrying) return void retrying.then(refreshNow);
      refreshNow();
    },
    /** Hält den Abruf am Laufen, solange mindestens ein Anzeigeort ihn braucht. */
    hold(interest: HubInterest): () => void {
      interests.add(interest);
      if (interests.size === 1) {
        listen();
        // **Eigene Sitzungen sofort**, die Flotten-Sicht dahinter: sie muss jeden Partner befragen
        // (Nutzerfund 24.11.2026: die Liste hing sekundenlang bei „loading…“).
        api
          .sessions({})
          .then(({ data }) => {
            if (interests.size > 0 && !status.get().loaded) status.publish({ sessions: data, loaded: true });
          })
          .catch(() => undefined);
        fleet.start();
        approvals.start();
        adapters.start();
      } else {
        void fleet.now();
        void approvals.now();
        if (interest.adapters && Date.now() - adaptersAt >= ADAPTERS_MS) void adapters.restart();
      }
      return () => {
        interests.delete(interest);
        if (interests.size > 0) return;
        for (const loop of [fleet, approvals, adapters]) loop.stop();
        for (const off of offs) off();
        offs = [];
        misses = dataFailures = liveAt = adaptersAt = 0;
        fleetSeen = fleetFailing = false;
        status.reset();
      };
    },
  };
}
