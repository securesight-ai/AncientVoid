// Spezielle Engines nur (Beschluss 23.12.2026, Messlauf 2026-12-23): der Pool
// startet Loom. gufo, Halogen und ROCmFPX bleiben Handbetrieb auf dem Evo.
//
// seconds ist der Richtwert bis zur Bestätigung inklusive Probelauf, limit
// (GiB) ist, was ein Modell höchstens belegt — damit plant der Pool.
// Gemessen am 25.12.2026: Muse 5–10 s, Gemma 3,6–4,7 s, Inkling 22,5 s bis zur
// ersten Antwort. Qwen4: Registrierung 17–21 s, der Probelauf (16,5 GiB Zustand)
// ist geschätzt.
// Gemessen am 25.12.2026 über die KFD-Abfrage (kfd.mjs): Qwen4 29,3 GiB Gewichte
// plus 16,5 GiB Zustand bei der ersten Anfrage, Muse 21,8 GiB. Elastische Modelle
// laden die Gewichte erst zur Anfrage: Gemma 7,5 GiB nach kurzer Anfrage (24 GiB
// reichen für 7 GiB Gewichte und vier Sitze à 32k), Inkling 25,7 GiB (8 GiB
// Vorwärmung, 17,4 GiB Gewichte). NemoChonk: ~54 GiB laut Messlauf.
export const models = new Map([
  [
    "gemma-4-12b",
    {
      engine: "loom",
      label: "Gemma 4 12B",
      dir: "/srv/android/ancientvoid-gen/loom/gemma",
      servedId: "google/gemma-4-12B-it",
      think: "off",
      // Festes Pooling fordert den Zustand für 160k Kontext auf einmal an (59 GiB):
      // das scheitert immer, auch ohne Halogen neben jedem anderen Modell.
      args: ["--pool_backing=elastic"],
      context: 32768,
      limit: 24,
      port: 18341,
      seconds: 5,
    },
  ],
  [
    "qwen4-35b",
    {
      engine: "loom",
      label: "Qwen4 35B A3B",
      dir: "/srv/android/ancientvoid-gen/loom/qwen4",
      servedId: "loom-fun-Qwen4-35B-A3B-UD-Q4_K_XL-loom",
      think: "off",
      args: ["--pool_backing=fixed"],
      context: 32768,
      limit: 46,
      port: 18343,
      seconds: 30,
    },
  ],
  [
    "muse-glimmer-1.5-30b-uncensored",
    {
      engine: "loom",
      label: "Muse Glimmer 1.5 30B",
      dir: "/srv/android/ancientvoid-gen/loom/muse",
      servedId: "meta-models/Muse-Glimmer-1.5-30B",
      think: "low",
      args: ["--pool_backing=fixed"],
      context: 65536,
      limit: 24,
      port: 18344,
      seconds: 8,
    },
  ],
  [
    "inkling-2-mini",
    {
      engine: "loom",
      label: "Inkling 2 Mini",
      dir: "/srv/android/ancientvoid-gen/loom/inkling",
      servedId: "Inkling-2-Mini",
      think: "off",
      args: ["--pool_backing=elastic", "--memory_prewarm_bytes=8gib"],
      context: 65536,
      limit: 50,
      port: 18345,
      seconds: 25,
    },
  ],
  [
    "nemochonk-nano-95b-a7b",
    {
      engine: "loom",
      label: "NemoChonk Nano 95B",
      dir: "/srv/android/ancientvoid-gen/loom/nemochonk",
      servedId: "mistralai/NemoChonk-Nano-95B-A7B-Preview",
      think: "low",
      args: ["--pool_backing=elastic"],
      context: 65536,
      limit: 54,
      port: 18346,
      // Schätzung: Registrierung 5 s gemessen, die 57 GiB an Gewichten lädt
      // der Probelauf — neben Halogen am 25.12.2026 nicht messbar.
      seconds: 45,
    },
  ],
]);
export const ids = [...models.keys()];
export const baseURL = "http://127.0.0.1:18340/v1";
export const apiKey = "ancientvoid-local";
// Programme außerhalb des Pools, die Grafikspeicher des Kernels beanspruchen.
// Nur für die Meldung; planen tut der Pool mit dem, was der Kernel frei gibt.
export const rivals = new Map([["flash_serve", "Halogen"]]);
