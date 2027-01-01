import { useEffect, useRef, useState } from 'react';
import { computeCountUpValue } from '../utils/motionMath';

export interface UseCountUpOptions {
  durationMs?: number;
}

export function useCountUp(targetValue: number, options: UseCountUpOptions = {}): number {
  const safeTarget = Number.isFinite(targetValue) ? targetValue : 0;
  const durationMs = options.durationMs ?? 600;
  const [displayValue, setDisplayValue] = useState<number>(safeTarget);
  const currentRef = useRef<number>(safeTarget);

  useEffect(() => {
    const startValue = Number.isFinite(currentRef.current) ? currentRef.current : 0;
    if (
      typeof window === 'undefined' ||
      typeof requestAnimationFrame === 'undefined' ||
      durationMs <= 0 ||
      startValue === safeTarget ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      currentRef.current = safeTarget;
      setDisplayValue(safeTarget);
      return;
    }

    let rafId = 0;
    let startTs: number | null = null;

    const tick = (ts: number) => {
      if (startTs === null) startTs = ts;
      const elapsed = ts - startTs;
      const progress = Math.min(1, elapsed / durationMs);
      const next = computeCountUpValue({
        start: startValue,
        end: safeTarget,
        progress,
      });
      currentRef.current = next;
      setDisplayValue(next);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        currentRef.current = safeTarget;
        setDisplayValue(safeTarget);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [safeTarget, durationMs]);

  return displayValue;
}
