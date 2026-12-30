/**
 * Was die eigene Spracherkennung (ADR-0195) braucht: ein fertiges Programm je System und ein Modell je Rechnergröße. Alles ist auf
 * Fassung und Prüfsumme festgelegt: Geladen und gestartet wird nur, was hier steht. Neue Fassung = neuer Eintrag samt `version`.
 */
export interface EngineFile {
  /** Name auf der Platte. */
  name: string;
  url: string;
  bytes: number;
  sha256: string;
}

export interface EngineModel {
  label: string;
  model: EngineFile;
  projector: EngineFile;
}

export interface EngineCatalog {
  /** Ändert sich, sobald sich Programm oder Modell ändern; eine ältere Installation wird dann erneuert. */
  version: string;
  /** Schlüssel `<platform>-<arch>` wie in Node. */
  programs: Readonly<Record<string, EngineFile>>;
  large: EngineModel;
  small: EngineModel;
}

const TAG = "b13809";
const program = (file: string, bytes: number, sha256: string): EngineFile => ({ name: file, url: `https://github.com/ggml-org/llama.cpp/releases/download/${TAG}/${file}`, bytes, sha256 });
const large = (file: string, bytes: number, sha256: string): EngineFile => ({ name: file, url: `https://huggingface.co/ggml-org/cohere-transcribe-2.0-GGUF/resolve/b26fe47af11efd31155c56ae45299a56840fcfb8/${file}`, bytes, sha256 });
const small = (file: string, bytes: number, sha256: string): EngineFile => ({ name: file, url: `https://huggingface.co/ggml-org/cohere-transcribe-2.0-nano-GGUF/resolve/b136349f147af4160b079e667e00601eda37a4a8/${file}`, bytes, sha256 });

/** llama.cpp (MIT) und Cohere Transcribe 2 (Apache-2.0), beide in der Fassung, mit der gemessen wurde (P0073). */
export const ENGINE_CATALOG: EngineCatalog = {
  version: `cohere-transcribe-2.0+${TAG}`,
  programs: {
    "linux-x64": program(`llama-${TAG}-bin-ubuntu-x64.tar.gz`, 24_880_664, "70b3a8f4e72340ced7286dbc3a01e7ce7b11716ccbc7dbceb316cbf05fe15044"),
    "linux-arm64": program(`llama-${TAG}-bin-ubuntu-arm64.tar.gz`, 20_310_554, "ae8451ac06f8a8e62ca97b29696102ae976b6d9379e2af6e95a70535a1a24529"),
    "darwin-arm64": program(`llama-${TAG}-bin-macos-arm64.tar.gz`, 17_971_829, "d99cd8d635f3d379be4121e6579f386f63ef633571baa8146868cc04b94fc47d"),
    "win32-x64": program(`llama-${TAG}-bin-win-cpu-x64.zip`, 27_823_311, "8d510e887e0c58773b8478f8f8195f8a126c1939e0b68d4c8428709a65e64d0f"),
    "win32-arm64": program(`llama-${TAG}-bin-win-cpu-arm64.zip`, 15_645_210, "a513e3418d902e2e108885891a99f12b92c05d0d912a37c0802bbf8a73b6f1fd"),
  },
  large: {
    label: "Cohere Transcribe 2",
    model: large("cohere-transcribe-2.0-Q8_0.gguf", 160_930_880, "5f116bff673ecc27741874ee67d1a21e81afac19ea6bdf0444a49d91dbf1077b"),
    projector: large("mmproj-cohere-transcribe-2.0-Q8_0.gguf", 2_105_130_240, "0e454afa0be67a1bd0b9bd9ee04ddd3edaec613a0ba709d0ef9b067000b94a7a"),
  },
  small: {
    label: "Cohere Transcribe 2 Nano",
    model: small("cohere-transcribe-2.0-nano-Q8_0.gguf", 89_564_544, "f74c2d3aad7fd4d21a35d4f073c52f773174f23f08e45714310defbc5ca711b7"),
    projector: small("mmproj-cohere-transcribe-2.0-nano-Q8_0.gguf", 383_457_888, "8d63b09ac86cea21f190e35a3e7dabd0a1357499590fa9c7984c6e72c51ef90c"),
  },
};

const GIB = 1024 ** 3;
/** Das große Modell belegt 2,5 GB. Darunter bliebe für die Agenten zu wenig. */
const LARGE_FROM = 12 * GIB;
const SMALL_FROM = 4 * GIB;
/** Entpacken und Protokoll. */
const SPARE_BYTES = 300 * 1024 ** 2;

export interface EnginePlan {
  small: boolean;
  label: string;
  files: { program: EngineFile; model: EngineFile; projector: EngineFile };
  totalBytes: number;
}

export type EngineFit = { ok: true; plan: EnginePlan } | { ok: false; problem: "platform" | "memory" };

/** Welche Fassung passt auf diesen Rechner? `memoryBytes` ist der eingebaute, nicht der freie Speicher. */
export function engineFor(catalog: EngineCatalog, machine: { platform: string; arch: string; memoryBytes: number }): EngineFit {
  const file = catalog.programs[`${machine.platform}-${machine.arch}`];
  if (!file) return { ok: false, problem: "platform" };
  // Ein Rechner mit „12 GB“ meldet etwas weniger, weil Teile reserviert sind.
  if (machine.memoryBytes < SMALL_FROM * 0.9) return { ok: false, problem: "memory" };
  const isSmall = machine.memoryBytes < LARGE_FROM * 0.9;
  const { label, model, projector } = isSmall ? catalog.small : catalog.large;
  return { ok: true, plan: { small: isSmall, label, files: { program: file, model, projector }, totalBytes: file.bytes + model.bytes + projector.bytes } };
}

export const neededBytes = (plan: EnginePlan, alreadyThere: number): number => plan.totalBytes - alreadyThere + SPARE_BYTES;
