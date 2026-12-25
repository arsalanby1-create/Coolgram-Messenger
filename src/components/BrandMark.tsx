import React from 'react';

interface CoolGramLogoMarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CoolGramLogoMarkProps['size']>, string> = {
  sm: 'w-10 h-10 rounded-xl shadow-[0_6px_16px_-4px_rgba(0,90,255,0.38)]',
  md: 'w-16 h-16 rounded-[18px] shadow-[0_14px_30px_-8px_rgba(0,90,255,0.42)]',
  lg: 'w-[84px] h-[84px] rounded-[24px] shadow-[0_18px_40px_-10px_rgba(0,90,255,0.48)]',
};

export function CoolGramLogoMark({ size = 'lg', className = '' }: CoolGramLogoMarkProps) {
  return (
    <div
      className={`relative overflow-hidden shrink-0 bg-[#020B1F] ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src="/assets/aistudio/coolgram_logo_under_1mb_b7a6c496.webp"
        alt="CoolGram"
        className="w-full h-full object-cover select-none"
        draggable={false}
      />
    </div>
  );
}
