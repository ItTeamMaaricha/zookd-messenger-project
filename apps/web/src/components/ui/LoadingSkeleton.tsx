import React from 'react';

export const AnimatedLoadingDots: React.FC<{ label?: string }> = ({ label }) => (
  <div className="inline-flex items-center gap-2.5 text-xs font-medium text-wa-text-secondary">
    <span className="inline-flex items-center gap-1">
      <span
        className="w-1.5 h-1.5 rounded-full bg-wa-green animate-bounce"
        style={{ animationDelay: '0ms' }}
      />
      <span
        className="w-1.5 h-1.5 rounded-full bg-wa-green animate-bounce"
        style={{ animationDelay: '140ms' }}
      />
      <span
        className="w-1.5 h-1.5 rounded-full bg-wa-green animate-bounce"
        style={{ animationDelay: '280ms' }}
      />
    </span>
    {label ? <span>{label}</span> : null}
  </div>
);

export const ChatListSkeleton: React.FC<{ count?: number }> = ({ count = 7 }) => (
  <div className="px-2 py-3 space-y-1.5">
    <div className="pb-2 flex justify-center">
      <AnimatedLoadingDots label="Syncing conversations..." />
    </div>
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="h-[72px] px-3 rounded-2xl flex items-center gap-3.5 bg-wa-bg-hover/40 animate-pulse"
      >
        <div className="w-12 h-12 rounded-full bg-wa-bg-input shrink-0" />
        <div className="flex-1 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div
              className="h-3.5 rounded-full bg-wa-bg-input"
              style={{ width: idx % 2 === 0 ? '46%' : '58%' }}
            />
            <div className="h-2.5 w-10 rounded-full bg-wa-bg-input" />
          </div>
          <div
            className="h-3 rounded-full bg-wa-bg-input/80"
            style={{ width: idx % 2 === 0 ? '76%' : '62%' }}
          />
        </div>
      </div>
    ))}
  </div>
);

export const ContactListSkeleton: React.FC<{ count?: number; label?: string }> = ({
  count = 6,
  label = 'Loading...',
}) => (
  <div className="p-4 space-y-2.5">
    <div className="pb-1 flex justify-center">
      <AnimatedLoadingDots label={label} />
    </div>
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="p-3.5 rounded-2xl flex items-center gap-3 bg-wa-bg-hover/40 animate-pulse"
      >
        <div className="w-10 h-10 rounded-full bg-wa-bg-input shrink-0" />
        <div className="flex-1 space-y-2">
          <div
            className="h-3.5 rounded-full bg-wa-bg-input"
            style={{ width: idx % 2 === 0 ? '42%' : '54%' }}
          />
          <div className="h-2.5 w-28 rounded-full bg-wa-bg-input/80" />
        </div>
        <div className="h-8 w-8 rounded-full bg-wa-bg-input shrink-0" />
      </div>
    ))}
  </div>
);
