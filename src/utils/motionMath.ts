export function easeOutCubic(progress: number): number {
  if (!Number.isFinite(progress)) return 1;
  const t = Math.min(1, Math.max(0, progress));
  return 1 - Math.pow(1 - t, 3);
}

export function computeCountUpValue(options: {
  start: number;
  end: number;
  progress: number;
}): number {
  const safeEnd = Number.isFinite(options.end) ? options.end : 0;
  const safeStart = Number.isFinite(options.start) ? options.start : 0;
  const eased = easeOutCubic(options.progress);
  const next = safeStart + (safeEnd - safeStart) * eased;
  return Number.isFinite(next) ? Math.round(next) : Math.round(safeEnd);
}

export function computeScrollProgressRatio(
  scrollY: number,
  scrollHeight: number,
  innerHeight: number,
): number {
  if (!Number.isFinite(scrollY) || !Number.isFinite(scrollHeight) || !Number.isFinite(innerHeight)) {
    return 0;
  }
  const scrollable = scrollHeight - innerHeight;
  if (scrollable <= 0) return 0;
  return Math.min(1, Math.max(0, scrollY / scrollable));
}

export function clampStaggerIndex(index: number, max = 8): number {
  if (!Number.isFinite(index) || index < 0) return 0;
  return Math.min(Math.floor(index), Math.max(0, Math.floor(max)));
}
