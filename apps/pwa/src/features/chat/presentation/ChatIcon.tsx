/**
 * Chat-Fassade — small line icons for the chat surface. One shape language, currentColor,
 * no external assets; the brand mark keeps its own mask.
 */
const ICONS = {
  sparkle: ["M12 3l2.2 5.3L20 10.5l-5.8 2.2L12 18l-2.2-5.3L4 10.5l5.8-2.2z"],
  compare: ["M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12", "M16 16l4 4M11 8v6M8 11h6"],
  summarize: ["M7 3h7l4 4v14H7zM14 3v5h4M10 12h6M10 16h6"],
  history: ["M5 7h14M5 12h14M5 17h9"],
  sliders: ["M5 7h8M17 7h2M5 17h2M11 17h8M15 5v4M9 15v4"],
  layers: ["M12 3l7 4v6l-7 4-7-4V7zM12 3v8l7 2M12 11l-7 2"],
  attach: ["M8 12l7-7a4 4 0 0 1 6 6l-9 9a5 5 0 0 1-7-7l8-8M9 13l6-6"],
  camera: ["M4 8h4l2-2h4l2 2h4v11H4zM12 10a3 3 0 1 0 0 6a3 3 0 0 0 0-6"],
  audio: ["M12 4v12m-4-4a4 4 0 0 0 8 0M6 20h12"],
  video: ["M4 7h11v10H4z", "M15 10l5-3v10l-5-3z"],
  chevron: ["M6 9l6 6 6-6"],
  chevronLeft: ["M15 6l-6 6 6 6"],
  mic: ["M9 8a3 3 0 0 1 6 0v4a3 3 0 0 1-6 0zM6 12a6 6 0 0 0 12 0M12 18v3M9 21h6"],
  stop: ["M9 9h6v6H9z"],
  send: ["M5 12l14-7-4 14-3-5-7-2z"],
  copy: ["M9 9h10v10H9zM5 15V5h10"],
  speaker: ["M4 10h4l6-4v12l-6-4H4zM17 9a4 4 0 0 1 0 6"],
  globe: ["M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"],
  pin: ["M12 21c-4-4.6-6-7.8-6-10.6a6 6 0 0 1 12 0c0 2.8-2 6-6 10.6z", "M12 8.2a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 0 0 0-4.4"],
  search: ["M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12M15.5 15.5L20 20"],
  close: ["M6 6l12 12M18 6L6 18"],
  plus: ["M12 5v14M5 12h14"],
  download: ["M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14"],
  image: ["M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4", "M15.5 9.5h.01"],
} as const;

export type ChatIconName = keyof typeof ICONS;

export function ChatIcon({ name }: { name: ChatIconName }) {
  return (
    <svg class="chat-icon" viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[name].map((path) => (
        <path d={path} />
      ))}
    </svg>
  );
}
