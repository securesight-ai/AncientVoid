const TICK_MS = 100;
/** So lange muss es nach dem Sprechen still sein. */
const QUIET_MS = 1_100;
/** Lauter als das Grundrauschen der ersten Messungen, mindestens aber hörbar. */
const FLOOR = 0.012;
const OVER_NOISE = 2.5;

/** Meldet einmal, wenn nach gesprochenen Worten Stille eintritt. Ohne WebAudio meldet es nie: dann beendet die Person selbst. */
export function onSilence(track: MediaStreamTrack | undefined, done: () => void): () => void {
  if (!track || typeof AudioContext === "undefined") return () => undefined;
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const spoken = speechEnd();
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    if (!spoken(Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length))) return;
    off();
    done();
  }, TICK_MS);
  const off = () => {
    clearInterval(timer);
    if (context.state !== "closed") void context.close();
  };
  return off;
}

/** Rechenkern ohne Mikrofon: bekommt je Takt die Lautstärke und sagt, wann der Satz zu Ende ist. */
export function speechEnd(): (level: number) => boolean {
  let noise = Infinity;
  let heard = 0;
  let quiet = 0;
  return (level) => {
    const loud = level > Math.max(FLOOR, noise * OVER_NOISE);
    if (!loud) noise = noise === Infinity ? level : noise * 0.9 + level * 0.1;
    if (loud) {
      heard += 1;
      quiet = 0;
      return false;
    }
    // Zwei laute Takte: ein Klick oder Tastenanschlag ist noch kein Wort.
    if (heard < 2) return false;
    quiet += TICK_MS;
    return quiet >= QUIET_MS;
  };
}
