import { useEffect, useMemo, useState } from 'react';
import {
  buildDriveProxyFallbackUrl,
  buildDriveThumbnailFallbackUrl,
  buildPublicDriveImageUrl,
  extractGoogleDriveFileId,
} from '../lib/googleDrive';
import teeCobaltPocket from '../assets/images/tee_cobalt_pocket_1797908458336.jpg';
import teeHeavyChalk from '../assets/images/tee_heavy_chalk_1797908460163.jpg';
import teeHeavyObsidian from '../assets/images/tee_heavy_obsidian_1797908459396.jpg';
import teeMenSlate from '../assets/images/tee_men_slate_1797908459213.jpg';
import teeWomenBaby from '../assets/images/tee_women_baby_1797908458427.jpg';

const STUDIO_FALLBACK_IMAGES = [
  teeHeavyObsidian,
  teeHeavyChalk,
  teeCobaltPocket,
  teeMenSlate,
  teeWomenBaby,
];

export function pickStudioFallback(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return STUDIO_FALLBACK_IMAGES[hash % STUDIO_FALLBACK_IMAGES.length];
}

function normalizeDisplaySrc(raw: string | undefined): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (typeof window !== 'undefined' && window.location.protocol === 'https:' && value.startsWith('http://')) {
    return value.replace(/^http:\/\//i, 'https://');
  }
  return value;
}

export function buildImageDisplayCandidates(raw: string | undefined): string[] {
  const safe = normalizeDisplaySrc(raw);
  if (!safe) return [];
  const driveId = extractGoogleDriveFileId(safe);
  if (driveId) {
    return Array.from(
      new Set([
        buildPublicDriveImageUrl(driveId),
        buildDriveThumbnailFallbackUrl(driveId),
        buildDriveProxyFallbackUrl(driveId),
      ]),
    );
  }
  return [safe];
}

interface ProductImageProps {
  src: string;
  secondarySrc?: string;
  alt: string;
  className?: string;
  priority?: boolean;
}

export function ProductImage({ src, secondarySrc, alt, className = '', priority = false }: ProductImageProps) {
  const primaryCandidates = useMemo(() => buildImageDisplayCandidates(src), [src]);
  const secondaryCandidates = useMemo(() => buildImageDisplayCandidates(secondarySrc), [secondarySrc]);

  const [primaryIdx, setPrimaryIdx] = useState(0);
  const [secondaryIdx, setSecondaryIdx] = useState(0);

  useEffect(() => {
    setPrimaryIdx(0);
  }, [src]);

  useEffect(() => {
    setSecondaryIdx(0);
  }, [secondarySrc]);

  const fallbackSrc = pickStudioFallback(alt || 'soi-store-tee');
  const primaryFailed = primaryCandidates.length === 0 || primaryIdx >= primaryCandidates.length;
  const displayPrimary = primaryFailed ? fallbackSrc : primaryCandidates[primaryIdx];

  const secondaryFailed = secondaryCandidates.length === 0 || secondaryIdx >= secondaryCandidates.length;
  const displaySecondary = secondaryFailed ? '' : secondaryCandidates[secondaryIdx];

  const canHoverSwap = Boolean(displaySecondary) && displaySecondary !== displayPrimary;

  if (canHoverSwap && displaySecondary) {
    return (
      <div className={`relative overflow-hidden bg-[#F2F0EC] dark:bg-[#1A1D24] ${className}`}>
        <img
          src={displayPrimary}
          alt={alt}
          referrerPolicy="no-referrer"
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => {
            if (!primaryFailed) setPrimaryIdx((idx) => idx + 1);
          }}
          className="block h-full w-full object-cover object-center transition-all duration-[550ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:group-hover:scale-[1.04] md:group-hover:opacity-0"
        />
        <img
          src={displaySecondary}
          alt={`${alt} - góc chụp thứ hai`}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => {
            if (!secondaryFailed) setSecondaryIdx((idx) => idx + 1);
          }}
          className="absolute inset-0 hidden h-full w-full scale-[1.01] object-cover object-center opacity-0 transition-all duration-[550ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:block md:group-hover:scale-[1.04] md:group-hover:opacity-100"
        />
      </div>
    );
  }

  return (
    <img
      src={displayPrimary}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => {
        if (!primaryFailed) setPrimaryIdx((idx) => idx + 1);
      }}
      className={`block bg-[#F2F0EC] object-cover object-center transition-transform duration-[550ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:group-hover:scale-[1.04] dark:bg-[#1A1D24] ${className}`}
    />
  );
}

