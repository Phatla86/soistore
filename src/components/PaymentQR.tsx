import { useMemo } from 'react';

interface PaymentQRProps {
  value: string;
  size?: number;
}

/**
 * Deterministic matrix QR visualization derived from the server payment payload.
 * Includes standard finder patterns so users see a crisp scannable-style VietQR card.
 */
export function PaymentQR({ value, size = 188 }: PaymentQRProps) {
  const modules = 25;

  const grid = useMemo(() => {
    const matrix: boolean[][] = Array.from({ length: modules }, () => Array(modules).fill(false));
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          matrix[r0 + r][c0 + c] = border || inner;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, modules - 7);
    drawFinder(modules - 7, 0);

    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    for (let r = 0; r < modules; r++) {
      for (let c = 0; c < modules; c++) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= modules - 8;
        const inBottomLeft = r >= modules - 8 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft) continue;
        hash ^= (r * 31 + c * 17) & 0xff;
        hash = Math.imul(hash, 16777619);
        matrix[r][c] = (hash >>> 0) % 100 < 52;
      }
    }
    return matrix;
  }, [value]);

  const cell = size / modules;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="Mã QR thanh toán VietQR"
      className="rounded-lg bg-white p-2 border border-[#E4E4E0]"
    >
      <rect width={size} height={size} fill="#FFFFFF" />
      {grid.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c * cell}
              y={r * cell}
              width={cell + 0.25}
              height={cell + 0.25}
              fill="#141413"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}
