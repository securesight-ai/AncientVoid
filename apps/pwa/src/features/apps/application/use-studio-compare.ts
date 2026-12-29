import { useEffect, useRef, useState } from "preact/hooks";
import type { StudioRequest } from "./ports.ts";

const LAST = 359;

/** Zwei gespeicherte Schnitte bildgenau nebeneinander; A führt, B folgt. */
export function useStudioCompare(request: StudioRequest) {
  const [versions, setVersions] = useState<number[]>([]);
  const [urls, setUrls] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [frame, setFrame] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const players = () => Array.from(box.current?.querySelectorAll("video") ?? []);
  useEffect(() => {
    setUrls([]);
    setFrame(0);
    setPlaying(false);
    setFailed(false);
    if (!versions.length) return;
    const ctl = new AbortController();
    const files: string[] = [];
    async function read() {
      const blobs = await Promise.all(
        versions.map(async (v) => (await request("schnitt/" + v, { signal: ctl.signal })).blob()),
      );
      if (ctl.signal.aborted) return;
      for (const b of blobs) files.push(URL.createObjectURL(b));
      setUrls(files);
    }
    void read().catch(() => {
      if (!ctl.signal.aborted) setFailed(true);
    });
    return () => {
      ctl.abort();
      files.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [versions, request]);
  function seek(n: number) {
    const f = Math.max(0, Math.min(LAST, n));
    setFrame(f);
    players().forEach((v) => {
      v.pause();
      v.currentTime = (f + 0.25) / 24;
    });
    setPlaying(false);
  }
  function toggle() {
    if (playing) {
      seek(frame);
      return;
    }
    if (frame === LAST) seek(0);
    setPlaying(true);
    void Promise.all(players().map((v) => v.play())).catch(() => {
      players().forEach((v) => v.pause());
      setPlaying(false);
    });
  }
  function follow(time: number) {
    if (!playing) return;
    setFrame(Math.min(LAST, Math.floor(time * 24)));
    const second = players()[1];
    if (second && Math.abs(time - second.currentTime) > 0.08) second.currentTime = time;
  }
  return { box, versions, setVersions, urls, failed, playing, frame, last: LAST, seek, toggle, follow };
}
