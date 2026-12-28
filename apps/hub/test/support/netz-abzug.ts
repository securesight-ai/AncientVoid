/**
 * EPIC-P110 T110.3 (ADR-0173): Abzüge der Netz-Sonde in der Form, wie `scripts/netz-probe.sh` sie schreibt —
 * anonymisiert; Reihen, Felder und Meldungen sind echt (omarchy, 28.12.2026).
 */

const KOPF = ["@@ netz-probe", "version=1", "modus=abzug", "jetzt=1798453883", "uptime=534669"];

const DIENSTE = [
  "@@ dienste/unit",
  "web.service|active|Web   Server|Tue 2026-12-22 06:00:43 UTC|Tue 2026-12-22 05:00:00 UTC|1048576|5000000000",
  "bad.service|failed|Kaputt|-|Mon 2026-12-28 10:13:53 UTC|-|5784000",
  "@@ dienste/user-unit",
  "webhook.service|active|Webhook|Tue 2026-12-22 06:00:51 UTC|Tue 2026-12-22 06:00:46 UTC|491520|35582256000",
  "@@ dienste/container",
  "c0ffee00000000000001|/worker-11|exited|2026-12-01T16:00:52.303394524Z|2026-12-01T16:00:52.473101941Z|2026-12-10T15:47:52.789826396Z|0",
  "c0ffee00000000000002|/kaputt|exited|2026-12-01T16:00:51.956038866Z|2026-12-01T16:00:52.127886115Z|2026-12-10T15:47:52.684415467Z|3",
  "c0ffee00000000000003|/läuft|running|2026-12-01T15:55:25.941450255Z|2026-12-02T08:00:00Z|0001-01-01T00:00:00Z|0",
];

const PORTS = [
  "@@ ports",
  "tcp|0.0.0.0:22|users:((\"sshd\",pid=12,fd=3))",
  "tcp|[::]:80|",
  "udp|127.0.0.1:53|",
  "tcp|[fe80::1]%eth0:443|",
  "tcp|100.100.100.42%tailscale0:18799|",
];

const DATEISYSTEM = [
  "@@ dateisystem/inode",
  "/|-|0|0",
  "/boot|12|5120|429496",
  "@@ dateisystem/mdstat",
  "Personalities : [raid1] [linear]",
  "md2 : active raid1 sdb1[1] sda1[0]",
  "      209584128 blocks super 1.2 [2/1] [U_]",
  "      bitmap: 1/1 pages [4KB], 65536KB chunk",
  "unused devices: <none>",
];

/** Der laufende Abzug: Dienste, Ports, Dateisysteme, RAID, Journal. */
export const ABZUG = [...KOPF, ...DIENSTE, ...PORTS, ...DATEISYSTEM, "@@ logs/journal", "groesse=1005.3M", ""].join("\n");

/** Die nächtlichen Reihen hinter dem laufenden Abzug: Stempel, Dateilisten, SMART, Tailscale, Firewall, Mounts, Cron. */
export const NACHT = [
  ...KOPF.filter((zeile) => zeile !== "modus=abzug"),
  "modus=nacht",
  ...DIENSTE,
  ...PORTS,
  ...DATEISYSTEM,
  "@@ stempel/vault-snapshots/.last-content-hash",
  "zeit=1798440000",
  "groesse=41",
  "3f9a1c…",
  "@@ stempel/brain-full-dump",
  "zeit=1798430000",
  "groesse=13207024737",
  "@@ stempel/restic-nacht",
  "! Datei nicht vorhanden: /var/backups/.restic-ok",
  "@@ stempel/fehler",
  "! ungültige Kennung: vault snapshots/last",
  "@@ logs/journal",
  "! journalctl: No journal files were found due to insufficient permissions.",
  "@@ logs/dateien",
  "! 3 Pfade ohne Leserecht",
  "1171083509760|1798440000|/var/log/journal/alt.log",
  "@@ dateien/tmp",
  "@@ dateien/bak",
  "4972|1788209161|/home/user/.hermes/config.yaml.bak-hooks",
  "! '/srv/gibt-es-nicht': No such file or directory",
  "! 15 Pfade ohne Leserecht",
  "@@ ssd/datei",
  "11811160064|1798453883|/mnt/modelle/deepseek-v4.1-flash-00001-of-00004.gguf",
  "@@ smart/nvme0n1",
  "SMART overall-health self-assessment test result: PASSED",
  "Critical Warning: 0x00",
  "Temperature: 41 Celsius",
  "Percentage Used: 3%",
  "Data Units Written: 114_377_552 [58.5 TB]",
  "@@ smart/sda",
  "! smartctl: Permission denied",
  "@@ netz/tailscale",
  "https://host.tail0000.ts.net:17878 (tailnet only)",
  "-- / proxy http://127.0.0.1:7878",
  "@@ netz/ufw",
  "! ERROR: You need to be root to run this script",
  "@@ dateisystem/fstab",
  "UUID=00000000-0000-4000-8000-000000000001  /home  btrfs  noatime,compress=zstd:1,subvol=@home  0 0",
  "@@ dateisystem/mounts",
  "/home /dev/mapper/omarchy_root[/@home] btrfs",
  "@@ cron/user",
  "17 * * * * /home/user/bin/backup.sh",
  "",
].join("\n");

/** Lesegeschwindigkeit großer Modell-Dateien (Read Disturb): zwei gelesen, eine nicht lesbar, ein Startpfad fehlt. */
export const LESERATE = [
  ...KOPF.filter((zeile) => zeile !== "modus=abzug"),
  "modus=leserate",
  "@@ ssd/leserate",
  "! '/home/user/.ollama/models': No such file or directory",
  "11417198222|11811160064|1798453883|1798454065|/home|rw,noatime,compress=zstd:1,ssd|/mnt/modelle/deepseek-v4.1-flash-00001-of-00004.gguf",
  "2300000000|13207024737|1797000000|1797000000|/home|rw,noatime,compress=zstd:1,ssd|/mnt/modelle/deepseek-v4.1-flash-00002-of-00004.gguf",
  "!|nicht lesbar|11811160064|1798453883|1798453883|/mnt/modelle/geheim.gguf",
  "!|dd: failed to read: Input/output error|--|--|--|/mnt/modelle/kaputt.safetensors",
  "",
].join("\n");
