export type WindowRect = { x: number; y: number; width: number; height: number };
/** Keep window controls reachable even after the parent is resized. */
export function fitWindow(rect: WindowRect, bounds: { width: number; height: number }): WindowRect {
  const width = Math.min(Math.max(280, rect.width), Math.max(1, bounds.width));
  const height = Math.min(Math.max(220, rect.height), Math.max(1, bounds.height));
  return { x: Math.max(0, Math.min(rect.x, bounds.width - width)), y: Math.max(0, Math.min(rect.y, bounds.height - height)), width, height };
}
