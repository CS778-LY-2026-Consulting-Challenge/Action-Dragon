type Rect = { left: number; right: number; top: number; bottom: number };

export function visiblePoint(bubble: Rect, box: Rect, windowWidth: number, windowHeight: number) {
  const top = Math.max(0, box.top);
  const bottom = Math.min(windowHeight, box.bottom);
  const left = Math.max(0, box.left);
  const right = Math.min(windowWidth, box.right);
  const w = Math.min(bubble.right, right) - Math.max(bubble.left, left);
  const h = Math.min(bubble.bottom, bottom) - Math.max(bubble.top, top);
  // A tall message cannot fit inside the transcript. Use the smaller rectangle as denominator.
  const max =
    Math.min(bubble.right - bubble.left, box.right - box.left, windowWidth) *
    Math.min(bubble.bottom - bubble.top, box.bottom - box.top, windowHeight);
  if (w <= 0 || h <= 0 || max <= 0 || w * h < max / 2) return null;
  return { x: Math.max(bubble.left, left) + w / 2, y: Math.max(bubble.top, top) + h / 2 };
}

export function readyIds(since: Map<string, number>, visible: Set<string>, now: number) {
  for (const id of since.keys()) if (!visible.has(id)) since.delete(id);
  const ready: string[] = [];
  for (const id of visible) {
    if (!since.has(id)) since.set(id, now);
    if (now - since.get(id)! >= 500 && ready.length < 100) ready.push(id);
  }
  return ready;
}
