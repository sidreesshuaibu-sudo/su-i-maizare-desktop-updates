import React, { useState, useEffect } from 'react';

interface BrandLogoProps {
  logoUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Official SU & I MAIZARE Emblem Logo.
 * Renders the signature Navy Blue rounded square with a bold white 'M' emblem and Royal Gold accents.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  logoUrl,
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const sizeClasses =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
      ? 'w-12 h-12 rounded-2xl'
      : 'w-10 h-10 rounded-xl';

  const cleanUrl = (logoUrl || '').trim();

  if (cleanUrl && !imgFailed) {
    return (
      <div
        className={`${sizeClasses} bg-[#0B132B] border border-amber-400/70 shadow-md overflow-hidden shrink-0 flex items-center justify-center ${className}`}
      >
        <img
          src={cleanUrl}
          alt="SU & I MAIZARE Logo"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain p-0.5"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClasses} bg-gradient-to-br from-[#0E1838] via-[#0B132B] to-[#070B14] border border-amber-400/80 shadow-md shadow-amber-500/20 overflow-hidden shrink-0 flex items-center justify-center ${className}`}
      aria-label="SU & I MAIZARE Official Logo"
    >
      <svg
        viewBox="0 0 64 64"
        className="w-full h-full"
        role="img"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="suGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
        </defs>
        {/* Rounded square border */}
        <rect
          x="4"
          y="4"
          width="56"
          height="56"
          rx="14"
          fill="#0B132B"
          stroke="url(#suGoldGrad)"
          strokeWidth="2"
        />
        {/* Bold White Letter M */}
        <text
          x="32"
          y="43"
          textAnchor="middle"
          fontFamily="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
          fontWeight="900"
          fontSize="30"
          letterSpacing="-1"
          fill="#FFFFFF"
        >
          M
        </text>
        {/* Royal Gold Accent Dot */}
        <circle cx="32" cy="51" r="2.5" fill="url(#suGoldGrad)" />
      </svg>
    </div>
  );
};
