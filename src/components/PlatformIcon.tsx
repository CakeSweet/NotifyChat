import { memo } from 'react';
import type { ChatPlatform } from '../shared/chatLogic';

interface PlatformIconProps {
  platform: ChatPlatform;
  className?: string;
}

export const PlatformIcon = memo(function PlatformIcon({
  platform,
  className = 'h-3.5 w-3.5',
}: PlatformIconProps) {
  if (platform === 'youtube') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <path
          d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33Z"
          fill="#FF0033"
        />
        <path d="M9.75 15.02V8.48l5.75 3.27-5.75 3.27Z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (platform === 'kick') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <rect x="1.5" y="1.5" width="21" height="21" rx="4.5" fill="#121212" />
        <path
          d="M5.5 4.5H10.5V9.5H12.5V7.5H14.5V4.5H19.5V9.5H17.5V11.5H15.5V12.5H17.5V14.5H19.5V19.5H14.5V16.5H12.5V14.5H10.5V19.5H5.5V4.5Z"
          fill="#53FC18"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M4.2 2L2.5 5.4v14.2h4.6V22l2.9-2.4h3.5l7.5-7.4V2H4.2Z"
        fill="#9146FF"
      />
      <path
        d="M19.3 11.3l-3.1 3.1h-4.6l-2.6 2.5v-2.5H5.7V3.7h13.6v7.6Z"
        fill="#FFFFFF"
      />
      <path
        d="M16.2 6.8h-1.7v4.7h1.7V6.8ZM11.9 6.8h-1.7v4.7h1.7V6.8Z"
        fill="#9146FF"
      />
    </svg>
  );
});
