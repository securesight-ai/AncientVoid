/**
 * EPIC-P110 T110.7 (ADR-0117, ADR-0154): SSH-Ausführung für netz-Dienste und SSD-Sammler.
 * Nutzt dieselben SSH-Optionen wie hostmetrics (BatchMode, ConnectTimeout, LogLevel=ERROR).
 */
import { execFile } from "node:child_process";

/** Konfiguration eines SSH-Hosts (aus hostMetrics.sshHosts). */
interface SshHostConfig {
  id: string;
  target: string;
  identityFile?: string | undefined;
}

/**
 * Erstellt eine SSH-Ausführungsfunktion für die in der Konfiguration definierten Hosts.
 * Die Funktion akzeptiert nur Hosts, die in `config.hostMetrics.sshHosts` konfiguriert sind.
 */
export function createSshAusfuehren(
  sshHosts: readonly SshHostConfig[],
  keyFile: (file: string | undefined) => string | undefined,
): (host: string, befehl: string) => Promise<string> {
  // Map von Host-ID zu Konfiguration für schnelle Lookups
  const hostMap = new Map<string, SshHostConfig>();
  for (const h of sshHosts) {
    hostMap.set(h.id, h);
  }

  return async (host: string, befehl: string): Promise<string> => {
    const config = hostMap.get(host);
    if (!config) {
      throw new Error(`SSH-Host '${host}' nicht konfiguriert`);
    }

    const identityFile = keyFile(config.identityFile);
    const args = [
      "-T",
      "-o", "BatchMode=yes",
      "-o", "ConnectTimeout=8",
      "-o", "LogLevel=ERROR",
      ...(identityFile ? ["-i", identityFile, "-o", "IdentitiesOnly=yes", "-o", "IdentityAgent=none"] : []),
      "--",
      config.target,
      befehl,
    ];

    return new Promise((resolve, reject) => {
      const child = execFile("ssh", args, { timeout: 15_000, maxBuffer: 1_048_576, killSignal: "SIGKILL" }, (err, stdout, stderr) => {
        if (!err) return resolve(stdout);
        const detail = (stderr || stdout || err.message).trim().split("\n").at(-1) ?? err.message;
        reject(Object.assign(new Error(err.killed ? `ssh: keine Antwort in 15 s` : detail.slice(0, 200)), { code: err.code }));
      });
      child.stdin?.end();
    });
  };
}