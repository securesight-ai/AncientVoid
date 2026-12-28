/**
 * EPIC-P110 T110.3 (ADR-0117, ADR-0154): Sammler für Dienste (systemctl, docker ps, ss).
 * Liest nur lesende Kommandos über die vorhandenen SSH-Proben; keine Eingaben aus der PWA.
 */
import type { NetzDienst } from "@ancientvoid/contracts";

/**
 * Port für den Dienst-Sammler: liest Units, Container und offene Ports von einem Host.
 * Implementierung: über die vorhandenen SSH-Proben (ADR-0117: `command=`, `restrict`, Timeout).
 */
export interface NetzDienstPort {
  /** Dienste eines Hosts: Units, Container, offene Ports. */
  dienste(host: string): readonly NetzDienst[] | Promise<readonly NetzDienst[]>;
}

/**
 * SSH-Kommando für systemd-Units: listet laufende und fehlgeschlagene Units.
 * Read-only, über den bereits beschränkten SSH-Schlüssel (ADR-0117).
 */
export const SYSTEMCTL_KOMMANDO = "systemctl list-units --state=running,failed --no-legend --plain";

/**
 * SSH-Kommando für Docker-Container: listet alle Container mit Status.
 * Read-only, über den bereits beschränkten SSH-Schlüssel (ADR-0117).
 */
export const DOCKER_KOMMANDO = "docker ps -a --format '{{.Names}}|{{.Status}}|{{.ID}}'";

/**
 * SSH-Kommando für offene Ports: listet lauschende Sockets.
 * Read-only, über den bereits beschränkten SSH-Schlüssel (ADR-0117).
 */
export const SS_KOMMANDO = "ss -ltnp";

/**
 * Parst die Ausgabe von `systemctl list-units --state=running,failed --no-legend --plain`.
 * Format: `UNIT <TAB> LOAD <TAB> ACTIVE <TAB> SUB <TAB> DESCRIPTION`
 */
export function parseSystemctl(ausgabe: string): readonly NetzDienst[] {
  const zeilen = ausgabe.split("\n").filter((z) => z.trim().length > 0);
  return zeilen.map((zeile) => {
    // Format: UNIT LOAD ACTIVE SUB DESCRIPTION
    // Beispiel: nginx.service loaded active running A high performance web server
    const teile = zeile.trim().split(/\s+/);
    const [unit = "", _load = "", active = "", _sub = "", ...rest] = teile;
    const name = unit.replace(/\.service$/, "").replace(/\.socket$/, "");
    const status = active === "active" ? "running" : active === "failed" ? "failed" : "stopped";
    const beschreibung = rest.join(" ").trim();
    return {
      id: unit,
      name: beschreibung.length > 0 ? beschreibung : name,
      status,
      seit: null, // TODO: Aus dem Verlauf oder EventStore ableiten
      ramMb: null, // TODO: Aus `ps` oder `systemctl show` ableiten
      cpuPercent: null, // TODO: Aus `ps` oder `systemctl show` ableiten
    };
  });
}

/**
 * Parst die Ausgabe von `docker ps -a --format '{{.Names}}|{{.Status}}|{{.ID}}'`.
 * Format: `NAME|STATUS|ID`
 */
export function parseDockerPs(ausgabe: string): readonly NetzDienst[] {
  const zeilen = ausgabe.split("\n").filter((z) => z.trim().length > 0);
  return zeilen.map((zeile) => {
    const [name = "", status = "", id = ""] = zeile.split("|");
    const istRunning = status.toLowerCase().includes("up");
    const istExited = status.toLowerCase().includes("exited");
    return {
      id: `docker:${id}`,
      name,
      status: istRunning ? "running" : istExited ? "stopped" : "unknown",
      seit: null, // TODO: Aus dem Verlauf oder EventStore ableiten
      ramMb: null, // TODO: Aus `docker stats` ableiten
      cpuPercent: null, // TODO: Aus `docker stats` ableiten
    };
  });
}

/**
 * Parst die Ausgabe von `ss -ltnp`.
 * Format: `Netid State Recv-Q Send-Q Local Address:Port Peer Address:Port Process`
 */
export function parseSS(ausgabe: string): readonly { port: number; protokoll: string; prozess: string | null }[] {
  const zeilen = ausgabe.split("\n").slice(1); // Header überspringen
  return zeilen
    .filter((z) => z.trim().length > 0)
    .map((zeile) => {
      const teile = zeile.split(/\s+/);
      const [netid = "", _state = "", _recvq = "", _sendq = "", lokal = "", _peer = "", ...rest] = teile;
      const [, portStr = ""] = lokal.split(":");
      const port = Number.parseInt(portStr, 10);
      const prozess = rest.join(" ").match(/users:\(\("([^"]+)"/)?.[1] ?? null;
      return {
        port: Number.isNaN(port) ? 0 : port,
        protokoll: netid,
        prozess,
      };
    })
    .filter((e) => e.port > 0);
}

/**
 * Erstellt einen Dienst-Sammler über eine SSH-Quelle.
 * Die SSH-Quelle muss die Kommandos ausführen können (ADR-0117: `command=`, `restrict`, Timeout).
 */
export function createNetzDienstPort(sshAusfuehren: (host: string, befehl: string) => Promise<string>): NetzDienstPort & { sammleSync(host: string): readonly NetzDienst[] } {
  let cache: readonly NetzDienst[] = [];
  let cacheHost: string | null = null;

  return {
    async dienste(host: string): Promise<readonly NetzDienst[]> {
      try {
        // Units, Container und Ports parallel lesen
        const [systemctlAusgabe, dockerAusgabe, ssAusgabe] = await Promise.all([
          sshAusfuehren(host, SYSTEMCTL_KOMMANDO).catch(() => ""),
          sshAusfuehren(host, DOCKER_KOMMANDO).catch(() => ""),
          sshAusfuehren(host, SS_KOMMANDO).catch(() => ""),
        ]);

        const units = parseSystemctl(systemctlAusgabe);
        const container = parseDockerPs(dockerAusgabe);
        const ports = parseSS(ssAusgabe);

        // Dienste mit offenen Ports anreichern
        const portZuordnung = new Map<number, string>();
        for (const p of ports) {
          if (p.prozess) {
            portZuordnung.set(p.port, p.prozess);
          }
        }

        const ergebnis = [...units, ...container].map((d) => {
          // TODO: Ports zuordnen, wenn der Prozessname übereinstimmt
          return d;
        });

        cache = ergebnis;
        cacheHost = host;

        return ergebnis;
      } catch {
        // Bei Fehlern: leere Liste (Ruhe)
        return [];
      }
    },

    sammleSync(host: string): readonly NetzDienst[] {
      if (cacheHost === host) {
        return cache;
      }
      return [];
    },
  };
}
/**
 * Type-Alias für den Dienst-Sammler (für state.ts).
 */
export type DiensteSammler = NetzDienstPort & { sammleSync?(host: string): readonly NetzDienst[] };
