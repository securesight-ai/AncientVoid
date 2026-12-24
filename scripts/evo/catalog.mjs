// Spezielle Engines nur (Beschluss 23.12.2026, Messlauf 2026-12-23): der Pool
// startet Loom. gufo, Halogen und ROCmFPX bleiben Handbetrieb auf dem Evo.
export const models = new Map([
  [
    "gemma-4-12b",
    {
      engine: "loom",
      dir: "/srv/android/ancientvoid-gen/loom/gemma",
      servedId: "google/gemma-4-12B-it",
      think: "off",
      args: ["--pool_backing=fixed"],
      context: 32768,
      limit: 24,
      port: 18341,
      seconds: 15,
    },
  ],
  [
    "qwen4-35b",
    {
      engine: "loom",
      dir: "/srv/android/ancientvoid-gen/loom/qwen4",
      servedId: "loom-fun-Qwen4-35B-A3B-UD-Q4_K_XL-loom",
      think: "off",
      args: ["--pool_backing=fixed"],
      context: 32768,
      limit: 46,
      port: 18343,
      seconds: 15,
    },
  ],
  [
    "muse-glimmer-1.5-30b-uncensored",
    {
      engine: "loom",
      dir: "/srv/android/ancientvoid-gen/loom/muse",
      servedId: "meta-models/Muse-Glimmer-1.5-30B",
      think: "low",
      args: ["--pool_backing=fixed"],
      context: 65536,
      limit: 24,
      port: 18344,
      seconds: 3,
    },
  ],
  [
    "inkling-2-mini",
    {
      engine: "loom",
      dir: "/srv/android/ancientvoid-gen/loom/inkling",
      servedId: "Inkling-2-Mini",
      think: "off",
      args: ["--pool_backing=elastic", "--memory_prewarm_bytes=8gib"],
      context: 65536,
      limit: 50,
      port: 18345,
      seconds: 15,
    },
  ],
  [
    "nemochonk-nano-95b-a7b",
    {
      engine: "loom",
      dir: "/srv/android/ancientvoid-gen/loom/nemochonk",
      servedId: "mistralai/NemoChonk-Nano-95B-A7B-Preview",
      think: "low",
      args: ["--pool_backing=elastic"],
      context: 65536,
      limit: 54,
      port: 18346,
      seconds: 5,
    },
  ],
]);
export const ids = [...models.keys()];
export const baseURL = "http://127.0.0.1:18340/v1";
export const apiKey = "ancientvoid-local";
