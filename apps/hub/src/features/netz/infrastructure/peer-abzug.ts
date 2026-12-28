/**
 * EPIC-P110 T110.7 (ADR-0173 §4, ADR-0017): der Abzug der Hosts mit eigenem Hub. Der Home-Hub liest bei jedem
 * Peer `GET /api/netz/abzug` — den eigenen Abzug dieses Hubs, ohne Bewertung — und legt ihn neben den Abzug
 * der eigenen Sammler. Bewertet wird hier, nach dem eigenen Soll: eine Regelquelle (ADR-0154).
 * Wie bei hostmetrics führt der Home-Hub beim Lesen zusammen: kein Takt, kein Start — ein Peer, der später
 * gekoppelt wird, erscheint mit dem nächsten Lesen.
 */
import { NetzHostAbzug } from "@ancientvoid/contracts";
import type { NetzAbzugPort, NetzHostSicht, NetzPeer, NetzPeers, NetzPeerWerk } from "../application/ports.ts";
import { NOCH_KEIN_ABZUG } from "../application/sicht.ts";
import type { NetzDienstStand, RaidFehler, StempelZeile } from "../domain/abzug.ts";

const FRIST_MS = 2_500;
const keinAbzug = (): NetzHostSicht => ({ gesammeltUm: null, fehler: NOCH_KEIN_ABZUG, dienste: [], sockets: [], raid: [], stempel: [], meldungen: [] });

const ms = (iso: string | null): number | null => (iso === null ? null : Date.parse(iso));

interface Stand {
  sicht: NetzHostSicht;
  sollFehltSeit: Map<string, number>;
  /** Meldung des letzten scheiternden Abrufs; null = der letzte Abruf gelang. */
  fehler: string | null;
  /** Ende des letzten Abrufs, gelungen oder nicht — der Abzug gilt bis `intervalSec` danach als frisch. */
  abgerufenUm: number;
}

/** Aus der Antwort des Peers die Sicht auf seinen Host; was der Peer an Rechenzeit und Ports sah, trägt sie nicht. */
function sichtAus(report: NetzHostAbzug): Pick<Stand, "sicht" | "sollFehltSeit"> {
  const dienste: NetzDienstStand[] = report.dienste.map((d) => ({ id: d.id, art: d.art, name: d.id, status: d.status, seitMs: ms(d.seit), ramBytes: null, cpuPercent: null, exitCode: d.exitCode, beendetMs: ms(d.beendet) }));
  const raid: RaidFehler[] = report.raid.map((r) => ({ name: r.name, ebene: r.ebene, aktive: r.aktive, mitglieder: r.mitglieder, defekt: true, seitMs: ms(r.seit) }));
  const stempel: StempelZeile[] = report.stempel.map((z) => ({ kennung: z.kennung, zeitMs: ms(z.zeit), bytes: z.bytes, inhalt: z.inhalt, fehler: z.fehler }));
  return {
    sicht: { gesammeltUm: report.gesammeltUm, fehler: report.fehler, dienste, sockets: [], raid, stempel, meldungen: [] },
    sollFehltSeit: new Map(report.sollFehltSeit.map((e) => [e.dienst, ms(e.seit) ?? 0])),
  };
}

export function createNetzPeerAbzug(lokal: NetzAbzugPort, peers: NetzPeers, deps: { intervalSec: number; fetch?: typeof fetch; now?: () => number }): NetzPeerWerk {
  const holen = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const frist = deps.intervalSec * 1000;
  const stand = new Map<string, Stand>();
  const laufend = new Map<string, Promise<void>>();

  async function lesen(peer: NetzPeer): Promise<void> {
    try {
      let res: Response;
      try {
        res = await holen(`${peer.url.replace(/\/$/, "")}/api/netz/abzug`, { headers: { authorization: `Bearer ${peer.token}` }, signal: AbortSignal.timeout(FRIST_MS) });
      } catch {
        throw new Error("nicht erreichbar");
      }
      // Alte Hubs kennen den Pfad nicht oder lassen ihn für Fleet-Token nicht zu.
      if (res.status === 404 || res.status === 403) throw new Error("Version zu alt — Hub auf diesem Host aktualisieren");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const gelesen = NetzHostAbzug.safeParse(await res.json().catch(() => null));
      if (!gelesen.success) throw new Error("unbekanntes Antwortformat");
      stand.set(peer.hostId, { ...sichtAus(gelesen.data), fehler: null, abgerufenUm: now() });
    } catch (error) {
      // Der letzte gute Abzug bleibt stehen; die Meldung sagt, warum er nicht aktuell ist.
      const alt = stand.get(peer.hostId);
      stand.set(peer.hostId, {
        sicht: alt?.sicht ?? keinAbzug(),
        sollFehltSeit: alt?.sollFehltSeit ?? new Map(),
        fehler: error instanceof Error ? error.message : String(error),
        abgerufenUm: now(),
      });
    }
  }

  function abrufenEin(peer: NetzPeer): Promise<void> {
    const schon = laufend.get(peer.hostId);
    if (schon) return schon; // ein hängender Abruf stapelt sich nicht
    const alt = stand.get(peer.hostId);
    if (alt && now() - alt.abgerufenUm < frist) return Promise.resolve();
    const flug = lesen(peer).finally(() => laufend.delete(peer.hostId));
    laufend.set(peer.hostId, flug);
    return flug;
  }

  return {
    abzug: {
      hosts: () => [...new Set([...lokal.hosts(), ...peers.peers().map((p) => p.hostId)])],
      host(id) {
        // Was die eigenen Sammler halten, gilt — auch wenn ein Peer denselben Namen trüge.
        if (lokal.hosts().includes(id)) return lokal.host(id);
        const ein = stand.get(id);
        return ein ? { ...ein.sicht, fehler: ein.fehler ?? ein.sicht.fehler } : keinAbzug();
      },
      // Lesegeschwindigkeiten misst nur der eigene Hub; ein Peer meldet sie nicht.
      leseBefunde: (host) => lokal.leseBefunde(host),
      nacht: (host) => lokal.nacht(host),
      sollFehltSeit: (host, dienst) => (lokal.hosts().includes(host) ? lokal.sollFehltSeit(host, dienst) : (stand.get(host)?.sollFehltSeit.get(dienst) ?? null)),
    },
    // Frische Abzüge kosten nichts; ein veralteter hält das Lesen höchstens eine Frist lang auf.
    abrufen: () => Promise.all(peers.peers().map(abrufenEin)).then(() => undefined),
  };
}
