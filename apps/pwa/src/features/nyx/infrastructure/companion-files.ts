import { ATLAS, type Companion } from "../domain/companion.ts";

const limit = 1024 * 1024;

function canvas(width: number) {
  const view = document.createElement("canvas");
  view.width = width;
  view.height = 64;
  return view.getContext("2d")!;
}

async function png(bytes: Uint8Array, width: number) {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 33 || bytes.length > limit || header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452 ||
      header.getUint32(16) !== width || header.getUint32(20) !== 64) throw new Error("PNG");
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
  if (bitmap.width !== width || bitmap.height !== 64) {
    bitmap.close();
    throw new Error("PNG");
  }
  return bitmap;
}

async function draw(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const ctx = canvas(2112);
  ctx.drawImage(image, 0, 0);
  return ctx;
}

export async function replaceFrames(src: string, index: number, files: File[]) {
  const count = ATLAS[index].frames;
  if (files.length !== count && files.length !== 1) throw new Error("frames");
  const ctx = await draw(src);
  const x = ATLAS.slice(0, index).reduce((n, s) => n + s.frames, 0) * 64;
  ctx.clearRect(x, 0, count * 64, 64);
  for (const [i, file] of files.entries()) {
    if (file.size > limit) throw new Error("size");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const single = files.length === 1 && new DataView(bytes.buffer).getUint32(16) === 64;
    const image = await png(bytes, single ? 64 : count * 64 / files.length);
    for (let j = 0; j < (single ? count : 1); j++) ctx.drawImage(image, x + (i + j) * 64, 0);
    image.close();
  }
  return ctx.canvas.toDataURL();
}

export async function importCompanion(file: File): Promise<Companion> {
  if (file.size > limit) throw new Error("size");
  const { unzipSync, strFromU8 } = await import("fflate");
  const allowed = new Set(["companion.json", "atlas.png", "preview.png"]);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      if (!allowed.delete(entry.name) || entry.originalSize > (entry.name === "companion.json" ? 4096 : limit) ||
          (entry.compression !== 0 && entry.compression !== 8)) throw new Error("ZIP");
      return true;
    },
  });
  if (allowed.size) throw new Error("ZIP");
  const manifest = JSON.parse(strFromU8(archive["companion.json"]));
  if (manifest.version !== 1 || typeof manifest.name !== "string" || !manifest.name.trim() ||
      manifest.name.length > 40 || !Array.isArray(manifest.states) || manifest.states.length !== ATLAS.length) throw new Error("manifest");
  const timing = ATLAS.map(({ state, frames }, i) => {
    const row = manifest.states[i];
    if (row.state !== state || row.frames !== frames || !Number.isInteger(row.ms) || row.ms < 50 || row.ms > 2000) throw new Error("state");
    return row.ms as number;
  });
  (await png(archive["preview.png"], 64)).close();
  const atlas = await png(archive["atlas.png"], 2112);
  const ctx = canvas(2112);
  ctx.drawImage(atlas, 0, 0);
  atlas.close();
  return { id: crypto.randomUUID(), name: manifest.name.trim(), image: ctx.canvas.toDataURL(), timing };
}

export async function downloadCompanion(item: Companion) {
  const { zipSync, strToU8 } = await import("fflate");
  const ctx = await draw(item.image);
  const preview = canvas(64);
  preview.drawImage(ctx.canvas, 0, 0);
  const states = ATLAS.map((row, i) => ({ ...row, ms: item.timing[i] }));
  const bytes = (view: HTMLCanvasElement) => Uint8Array.from(atob(view.toDataURL().split(",")[1]), (ch) => ch.charCodeAt(0));
  const zip = zipSync({
    "companion.json": strToU8(JSON.stringify({ version: 1, name: item.name, states }, null, 2)),
    "atlas.png": bytes(ctx.canvas),
    "preview.png": bytes(preview.canvas),
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: "application/zip" }));
  a.download = "companion.zip";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
