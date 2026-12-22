import { useState } from 'react';
import { Shirt } from 'lucide-react';

interface ProductImageProps {
  src: string;
  secondarySrc?: string;
  alt: string;
  className?: string;
}

export function ProductImage({ src, secondarySrc, alt, className = '' }: ProductImageProps) {
  const [failed, setFailed] = useState(false);
  const [secFailed, setSecFailed] = useState(false);

  if (secondarySrc && !secFailed && !failed) {
    return (
      <div className={`grid grid-cols-2 overflow-hidden bg-[#ECECE8] ${className}`}>
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <img
          src={secondarySrc}
          alt={`${alt} - phối màu thứ hai`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setSecFailed(true)}
          className="h-full w-full object-cover border-l border-white/60 transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#ECECE8] to-[#DFDFDA] p-6 text-center ${className}`}
      >
        <Shirt className="h-10 w-10 text-[#5C5C58]" strokeWidth={1.5} aria-hidden="true" />
        <span className="mt-2 text-xs font-medium text-[#5C5C58] line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={`bg-[#ECECE8] object-cover transition-transform duration-300 group-hover:scale-[1.03] ${className}`}
    />
  );
}
