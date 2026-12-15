/** WebSocket.OPEN (readyState 1, WHATWG) — die Präsentation fragt den Zustand, ohne das Browser-Global zu nennen. */
export const isSocketOpen = (socket: { readyState: number }): boolean => socket.readyState === 1;
