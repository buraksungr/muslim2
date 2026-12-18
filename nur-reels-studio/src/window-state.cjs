function intersects(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
function restoreWindowBounds(saved, displays, defaults = {}) {
  const minWidth = defaults.minWidth || 1120, minHeight = defaults.minHeight || 700;
  const width = Math.max(minWidth, Number(saved?.width) || defaults.width || 1520);
  const height = Math.max(minHeight, Number(saved?.height) || defaults.height || 960);
  const fallback = { x: 80, y: 60, width, height, isMaximized: false };
  if (!Number.isFinite(Number(saved?.x)) || !Number.isFinite(Number(saved?.y))) return fallback;
  const candidate = { x: Number(saved.x), y: Number(saved.y), width, height };
  const usable = (displays || []).some(display => intersects(candidate, display.workArea || display.bounds || display));
  return usable ? { ...candidate, isMaximized: Boolean(saved?.isMaximized) } : fallback;
}
module.exports = { intersects, restoreWindowBounds };
