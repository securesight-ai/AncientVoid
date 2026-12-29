/**
 * Wie lange eine Verdichtung bei pi warten darf.
 *
 * Gemessen an erfolgreichen Läufen (29.12.2026): pi mit Qwen4 Mitte 80 s (37–168 s),
 * pi mit DeepSeek V4.1 Mitte 20 min (3–67 min). Die alte Grenze von zwei Minuten schnitt
 * genau das langsame Modell ab: die Anfrage lief ab, die Verdichtung galt als fehlgeschlagen,
 * der Kontext blieb voll stehen — der 32k-429-Fall, den die Schwelle gerade verhindern soll.
 *
 * 30 Minuten decken die beobachtete Mitte und weite Teile der Spanne ab. Was länger dauert,
 * meldet danach ehrlich einen Fehlschlag, statt die Sitzung hängen zu lassen.
 */
export const VERDICHTUNG_FRIST_MS = 30 * 60_000;
