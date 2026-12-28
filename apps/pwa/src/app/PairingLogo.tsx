// Eigene Striche statt Schriftzeichen, damit auch Geräte ohne Runenfont die Wechsel zeigen.
const glyphs = ["M1 12V0L9 5L1 8", "M5 12V0M0 2L5 7L10 2", "M5 0L10 6L5 12L0 6Z",
  "M1 0V12L9 0V12", "M1 0L9 12M9 0L1 12", "M2 12V0L9 4L2 7L9 12", "M1 5L5 0L9 5M5 0V12"];

/** Die Koordinaten folgen den Kanten des 384px-Originals. Die beiden
 * Schriftbänder laufen in den Fluchten der linken und rechten Seiten. */
export function PairingLogo() {
  return (
    <div class="pairing-sky" aria-hidden="true">
      <div class="pairing-cube">
        <img src={`${import.meta.env.BASE_URL}assets/logo.webp`} alt="" width="384" height="384" />
        <svg viewBox="0 0 384 384" fill="none" stroke="currentColor">
          <g class="pairing-fire">
            <path d="M56 272 Q18 211 46 173 Q29 200 59 213 Q22 141 68 83 Q53 143 73 113 M82 98 Q126 72 109 40 Q135 53 131 72 Q167 45 196 8 Q188 57 214 48 Q203 26 224 20 Q211 59 291 96 L192 42Z" />
            <path d="M321 264 Q363 216 329 171 Q361 192 329 139 Q338 103 305 73 Q316 124 290 90 Q267 74 271 32 Q238 71 303 112Z" />
          </g>
          <path class="pairing-pulse" pathLength="100" d="M192 38L318 109L332 286L192 313L52 286L65 109Z" />
          <path class="pairing-pulse pairing-pulse-inner" pathLength="100" d="M53 286L192 258L331 286M192 258V38" />
          {[0, 1].map((side) => (
            <g key={side} transform={side ? "translate(221 60) skewY(24) skewX(3)" : "translate(83 109) skewY(-24) skewX(-3)"}>
              <g class="pairing-runes" stroke-width="2" stroke-linecap="round">
                {[0, 1, 2].map((column) => (
                  <g class="pairing-stream" key={column}>
                    {Array.from({ length: 8 }, (_, j) => {
                      const index = (column * 3 + side + j) % glyphs.length;
                      return (
                        <g key={j} transform={`translate(${column * 34} ${(side ? 16 : 32) + j * 16})`}>
                          <path d={glyphs[index]} />
                          <path d={glyphs[(index + 2) % glyphs.length]} />
                        </g>
                      );
                    })}
                  </g>
                ))}
              </g>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
