import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { rivals } from "./catalog.mjs";

// Wie viel Grafikspeicher der Kernel noch vergibt — über alle Programme hinweg.
// Das steht in keiner Datei unter /proc oder /sys: mem_info_gtt_used zählt nur
// residente Seiten (Halogen: 21 GiB), der Kernel rechnet aber gemerkte Reserven
// (Halogen: über 80 GiB). Nur die Abfrage an /dev/kfd nennt den freien Teil, und
// die sagte am 25.12.2026 mit laufendem Halogen 30 GiB voraus — genau dort gab
// loom-serve mit RESOURCE_EXHAUSTED auf.
const probe = process.env.KFD_PROBE ?? "python3";
const script = `
import fcntl, glob, os, struct
gpu = max(int(open(p).read()) for p in glob.glob("/sys/class/kfd/kfd/topology/nodes/*/gpu_id"))
fd = os.open("/dev/kfd", os.O_RDWR)
try:
    buf = bytearray(struct.pack("<QII", 0, gpu, 0))
    fcntl.ioctl(fd, 0xC0104B23, buf, True)
    print(struct.unpack("<QII", buf)[0])
finally:
    os.close(fd)
`;

/** Freier Grafikspeicher in Bytes; NaN, wenn der Kernel ihn nicht sagt. */
export function kfdAvailable() {
  try {
    const bytes = execFileSync(probe, ["-c", script], { encoding: "utf8" }).trim();
    return /^\d+$/.test(bytes) ? Number(bytes) : NaN;
  } catch {
    return NaN;
  }
}

/** Programme von außerhalb des Pools, die gerade laufen (für die Meldung, nicht die Planung). */
export function kfdHolders(proc = process.env.PROCFS ?? "/proc") {
  const names = readdirSync(proc, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name))
    .flatMap((entry) => {
      try {
        return [rivals.get(readFileSync(proc + "/" + entry.name + "/comm", "utf8").trim())];
      } catch {
        return [undefined];
      }
    })
    .filter((name) => name !== undefined);
  return [...new Set(names)];
}
