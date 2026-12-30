/** WAV mit 16 kHz, mono, 16 Bit: die eine Form, die Hub und Erkennung austauschen. */
import { SAMPLE_RATE } from "./sections.ts";

export function wavOf(samples: Int16Array): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string): void => [...value].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => view.setInt16(44 + i * 2, sample, true));
  return bytes;
}

/** Der Ton einer WAV; `null` bei jeder anderen Form (Gleitkomma, Stereo, 44,1 kHz), die vorher gewandelt werden muss. */
export function samplesOf(wav: Uint8Array): Int16Array | null {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const tag = (at: number): string => String.fromCharCode(...wav.subarray(at, at + 4));
  if (wav.byteLength < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let fits = false;
  for (let at = 12; at + 8 <= wav.byteLength; ) {
    const size = view.getUint32(at + 4, true);
    const from = at + 8;
    if (tag(at) === "fmt " && from + 16 <= wav.byteLength) {
      fits = view.getUint16(from, true) === 1 && view.getUint16(from + 2, true) === 1 && view.getUint32(from + 4, true) === SAMPLE_RATE && view.getUint16(from + 14, true) === 16;
    }
    if (tag(at) === "data") {
      // Aufnahmen, die in eine Leitung geschrieben wurden, tragen hier oft eine falsche Länge.
      return fits ? pcmSamples(wav.subarray(from, Math.min(from + size, wav.byteLength))) : null;
    }
    at = from + size + (size % 2);
  }
  return null;
}

/** Rohe Bytes (Little Endian) als Abtastwerte; ein halber Wert am Ende fällt weg. */
export function pcmSamples(bytes: Uint8Array): Int16Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Int16Array.from({ length: bytes.byteLength >> 1 }, (_, i) => view.getInt16(i * 2, true));
}
