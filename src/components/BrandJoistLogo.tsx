import React from 'react';

interface BrandJoistLogoProps {
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandJoistMark({
  className = 'w-7 h-7',
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 22C12 14.268 18.268 8 26 8H42C44.7614 8 47 10.2386 47 13V42C47 44.7614 44.7614 47 42 47H24C17.3726 47 12 41.6274 12 35V22Z"
        fill="#1B1464"
      />
      <path
        d="M12 65C12 58.3726 17.3726 53 24 53H42C44.7614 53 47 55.2386 47 58V87C47 89.7614 44.7614 92 42 92H26C18.268 92 12 85.732 12 78V65Z"
        fill="#0071BC"
      />
      <path
        d="M53 11C53 9.34315 54.3431 8 56 8H69C80.598 8 90 17.402 90 29C90 38.9411 81.9411 47 72 47H56C54.3431 47 53 45.6569 53 44V11Z"
        fill="#F15A24"
      />
      <path
        d="M53 56C53 54.3431 54.3431 53 56 53H72C81.9411 53 90 61.0589 90 71C90 82.598 80.598 92 69 92H56C54.3431 92 53 90.6569 53 89V56Z"
        fill="#FBB03B"
      />
    </svg>
  );
}

export function BrandJoistLogo({
  showWordmark = true,
  size = 'md',
  className = '',
}: BrandJoistLogoProps) {
  const iconSize = size === 'sm' ? 'w-6 h-6' : size === 'lg' ? 'w-9 h-9' : 'w-7 h-7';
  const textSize =
    size === 'sm' ? 'text-[17px]' : size === 'lg' ? 'text-[24px]' : 'text-[20px]';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 whitespace-nowrap ${className}`}>
      <BrandJoistMark className={iconSize} />
      {showWordmark && (
        <span
          className={`font-display font-extrabold tracking-[-0.03em] text-[#1B1464] leading-none ${textSize}`}
        >
          BrandJoist
        </span>
      )}
    </span>
  );
}
