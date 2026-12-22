import { useEffect, useState } from "preact/hooks";
import { DEVICE_DEFAULT_IMAGE } from "@ancientvoid/contracts";
import { useDevicesFrame } from "./frame-context.ts";

/** Neuen AVD anlegen: installierte Images laden (das erste gilt, wenn das Standard-Image fehlt), anlegen, melden. */
export function useCreateAvd(onCreated: (name: string) => void, onError: (m: string) => void) {
  const { api } = useDevicesFrame();
  const [image, setImage] = useState(DEVICE_DEFAULT_IMAGE);
  const [images, setImages] = useState<string[]>([]);
  useEffect(() => {
    void api
      .deviceImages()
      .then((r) => {
        setImages(r.images);
        if (r.images.length > 0 && !r.images.includes(DEVICE_DEFAULT_IMAGE)) setImage(r.images[0]!);
      })
      .catch(() => undefined);
  }, []);
  /** `onDone` läuft vor `onCreated`, sobald der AVD angelegt ist. */
  const create = (input: { name: string; image: string; profile: string }, onDone: () => void) => {
    void api
      .deviceCreateAvd(input)
      .then((avd) => {
        onDone();
        onCreated(avd.name);
      })
      .catch((err) => onError(err instanceof Error ? err.message : "AVD-Anlage fehlgeschlagen"));
  };
  return { image, setImage, images, create };
}
