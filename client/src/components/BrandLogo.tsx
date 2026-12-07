import { useState } from 'react';

interface BrandLogoProps {
  className?: string;
  alt?: string;
}

export function BrandLogo({ className = 'w-10 h-10 rounded-xl', alt = 'La Mappe' }: BrandLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <span
        role="img"
        aria-label={alt}
        className={`inline-block overflow-hidden shadow-[0_6px_18px_rgba(0,0,0,0.45)] ring-1 ring-[#D4AF37]/40 bg-[#0B0E14] ${className}`}
      >
        <svg viewBox="0 0 64 64" className="w-full h-full block" aria-hidden="true">
          <rect width="64" height="64" rx="15" fill="#0B0E14" />
          <rect x="4" y="4" width="56" height="56" rx="12" fill="#0D3A2A" stroke="#D4AF37" strokeWidth="2.2" />
          <g transform="rotate(11 36 33)">
            <rect x="24" y="13" width="24" height="35" rx="4.5" fill="#151C28" stroke="#00D4FF" strokeWidth="1.6" />
            <path d="M36 24 L40 30.5 L36 37 L32 30.5 Z" fill="#00D4FF" fillOpacity="0.9" />
          </g>
          <g transform="rotate(-7 27 34)">
            <rect x="14" y="14" width="26" height="37" rx="5" fill="#FAF7EE" />
            <path d="M21.5 23 L23 18.5 L27 21 L31 18.5 L32.5 23 Z" fill="#D4AF37" />
            <text
              x="27"
              y="43.5"
              textAnchor="middle"
              fontFamily="Georgia, serif"
              fontWeight="800"
              fontSize="24"
              fill="#C1121F"
            >
              3
            </text>
          </g>
        </svg>
      </span>
    );
  }

  return (
    <img
      src="/logo-emblem.png"
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`block object-cover select-none shadow-[0_6px_18px_rgba(0,0,0,0.45)] ring-1 ring-[#D4AF37]/35 ${className}`}
      draggable={false}
    />
  );
}
