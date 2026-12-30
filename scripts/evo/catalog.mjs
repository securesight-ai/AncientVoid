// Spezielle Engines nur (Beschluss 23.12.2026, Messlauf 2026-12-23): der Pool
// startet Loom. gufo und ROCmFPX bleiben Handbetrieb auf dem Evo; Halogen
// verwaltet die Brücke seit dem Beschluss vom 25.12.2026 mit.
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
      // Elastisch belegt der Zustand erst bei Bedarf: Preset `chat` = 160768.
      args: ["--pool_backing=elastic"],
      context: 160768,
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
      // Preset `vision-mtp-128k` (KV 21.120 B/Token × 4 Rows ≈ 10,9 GiB auf
      // 29,3 GiB Gewichte — passt in den Planwert; 256k ≈ 51 GiB passt nicht).
      args: ["--pool_backing=fixed", "--preset=vision-mtp-128k"],
      context: 131072,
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
      // Preset `chat-64k` = 65536; 128k passt nicht: Gewichte allein 21,8 GiB
      // bei Planwert 24 GiB, KV käme obendrauf.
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
      // Preset `chat` = 262144 (elastisch, Zustand erst bei Bedarf).
      context: 262144,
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
      // Preset `chat-128k` = 131072, eine Zeile (rows: 1).
      context: 131072,
      limit: 54,
      port: 18346,
      // Schätzung: Registrierung 5 s gemessen, die 57 GiB an Gewichten lädt
      // der Probelauf — neben Halogen am 25.12.2026 nicht messbar.
      seconds: 45,
    },
  ],
]);
// Halogen läuft nicht im Pool: Die Units gehören securesight, die Brücke startet
// und stoppt sie über den Vermittler, die Antworten laufen wie beim Pool über
// SSH an seinen Anschluss auf dem Evo (sim/P0071). Beim Start braucht es die Maschine allein: 88,9 GiB laut eigenem
// Startbericht, 90 GiB nach der KFD-Abfrage vom 25.12.2026 (120 GiB gesamt, 30
// bleiben). seconds ist der Richtwert bis zur Antwort: am 25.12.2026 gemessen
// 44–94 s, einmal 237 s direkt nach Qwen4 (Gewichte von der Platte, ein
// gescheiterter Versuch, den die Unit von selbst wiederholte).
export const halogen = {
  id: "halogen-qwen3.8-flash-next-uncensored-iq4xs",
  label: "Halogen Qwen3.8 Flash Next",
  // Anschluss des Dienstes auf dem Evo (Port-Vertrag des Eigentümers); die
  // Brücke fragt dort ohne Schlüssel nach, ob er antwortet.
  port: 18099,
  // Wie der Pool es nennt, wenn es den Grafikspeicher hält (rivals unten).
  holder: "Halogen",
  unit: "halogen-uncensored-server.service",
  // Das W4B-Pendant teilt Anschluss und Grafikspeicher: Es weicht mit.
  units: ["halogen-uncensored-server.service", "halogen-server.service"],
  context: 131072,
  maxTokens: 32768,
  reasoning: true,
  seconds: 120,
};
/** Kein Modell, sondern „wer gerade geladen ist“ (Zeratuls erster lokaler Fallback, sim/P0071). */
export const laufend = "laufend";
/** Das Modell für „laufend“, wenn nichts geladen ist: 131k Kontext, bereit in rund 30 s. */
export const ohneGeladenes = "qwen4-35b";
/** Alles, was die Brücke ausliefert: die Modelle des Pools und Halogen. */
export const ids = [...models.keys(), halogen.id];
export const entry = (id) => (id === halogen.id ? halogen : models.get(id));
export const baseURL = "http://127.0.0.1:18340/v1";
export const apiKey = "ancientvoid-local";
// Programme außerhalb des Pools, die den Grafikspeicher des Kernels beanspruchen,
// und wie der Pool sie nennt: Prozessname und Name im Satz. Neben ihnen startet
// der Pool nichts; die Brücke hält Halogen an (Beschluss 25.12.2026).
export const rivals = new Map([["flash_serve", "Halogen"]]);
