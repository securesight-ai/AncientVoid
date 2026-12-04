export function fitSessionMenu(menu: HTMLDetailsElement | null): void {
  if (!menu?.open) return;
  const items = menu.querySelector<HTMLElement>(".session-menu-items");
  if (!items) return;
  const top = items.getBoundingClientRect().top;
  let bottom = window.visualViewport
    ? window.visualViewport.offsetTop + window.visualViewport.height
    : window.innerHeight;
  for (let parent = menu.parentElement; parent; parent = parent.parentElement) {
    if (/^(hidden|clip|auto|scroll)$/.test(getComputedStyle(parent).overflowY))
      bottom = Math.min(bottom, parent.getBoundingClientRect().bottom);
  }
  const zoom =
    Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--ui-zoom"),
    ) || 1;
  items.style.maxHeight = `${Math.max(1, bottom - top - 8) / zoom}px`;
}
