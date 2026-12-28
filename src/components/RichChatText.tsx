import { memo, useMemo, useState } from 'react';
import {
  resolveCheerTier,
  tokenizeMessageText,
  type TwitchEmoteSpan,
} from '../shared/twitchEmotes';

interface BitsDiamondIconProps {
  color: string;
  size: number;
}

function BitsDiamondIcon({ color, size }: BitsDiamondIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="inline-block shrink-0"
    >
      <path d="M10 1.5L17.5 11.2L10 18.5L2.5 11.2L10 1.5Z" fill={color} />
      <path d="M10 1.5L13.6 10.6L10 18.5L6.4 10.6L10 1.5Z" fill="#ffffff" fillOpacity="0.28" />
    </svg>
  );
}

interface EmoteImageProps {
  alt: string;
  url1x: string;
  url2x: string;
  size: number;
  eager?: boolean;
}

const EmoteImage = memo(function EmoteImage({
  alt,
  url1x,
  url2x,
  size,
  eager = false,
}: EmoteImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <span>{alt}</span>;
  }

  return (
    <img
      src={url1x}
      srcSet={url2x !== url1x ? `${url1x} 1x, ${url2x} 2x` : undefined}
      alt={alt}
      title={alt}
      width={size}
      height={size}
      loading={eager ? 'eager' : 'lazy'}
      decoding={eager ? 'sync' : 'async'}
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className="inline-block align-[-0.25em] object-contain mx-0.5 select-none"
    />
  );
});

interface CheermoteTokenProps {
  prefix: string;
  amount: number;
  color: string;
  url1x: string;
  url2x: string;
  size: number;
  eager?: boolean;
}

const CheermoteToken = memo(function CheermoteToken({
  prefix,
  amount,
  color,
  url1x,
  url2x,
  size,
  eager = false,
}: CheermoteTokenProps) {
  const [failed, setFailed] = useState(false);
  const label = `${prefix}${amount}`;

  return (
    <span
      className="inline-flex items-center gap-0.5 align-[-0.2em] mx-0.5 whitespace-nowrap"
      title={label}
    >
      {failed ? (
        <BitsDiamondIcon color={color} size={Math.max(12, size - 4)} />
      ) : (
        <img
          src={url1x}
          srcSet={url2x !== url1x ? `${url1x} 1x, ${url2x} 2x` : undefined}
          alt={label}
          width={size}
          height={size}
          loading={eager ? 'eager' : 'lazy'}
          decoding={eager ? 'sync' : 'async'}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={{ width: size, height: size }}
          className="inline-block object-contain select-none"
        />
      )}
      <span
        className="font-mono text-[0.88em] font-semibold tabular-nums"
        style={{ color }}
      >
        {amount}
      </span>
    </span>
  );
});

export interface RichChatTextProps {
  text: string;
  emotes?: TwitchEmoteSpan[];
  bits?: number;
  emoteSize?: number;
  eager?: boolean;
}

export const RichChatText = memo(function RichChatText({
  text,
  emotes,
  bits,
  emoteSize = 20,
  eager = false,
}: RichChatTextProps) {
  const segments = useMemo(
    () => tokenizeMessageText(text, emotes, bits),
    [text, emotes, bits]
  );

  if (segments.length === 1 && segments[0].type === 'text') {
    return <>{segments[0].text}</>;
  }

  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <span key={idx}>{seg.text}</span>;
        }
        if (seg.type === 'emote') {
          return (
            <EmoteImage
              key={`${seg.id}-${idx}`}
              alt={seg.alt}
              url1x={seg.url1x}
              url2x={seg.url2x}
              size={emoteSize}
              eager={eager}
            />
          );
        }
        return (
          <CheermoteToken
            key={`${seg.prefix}-${seg.amount}-${idx}`}
            prefix={seg.prefix}
            amount={seg.amount}
            color={seg.color}
            url1x={seg.url1x}
            url2x={seg.url2x}
            size={emoteSize}
            eager={eager}
          />
        );
      })}
    </>
  );
});

export interface BitsBadgeProps {
  bits: number;
  label: string;
  compact?: boolean;
}

export const BitsBadge = memo(function BitsBadge({
  bits,
  label,
  compact = false,
}: BitsBadgeProps) {
  const { color } = resolveCheerTier(bits);
  return (
    <span
      data-testid="bits-badge"
      className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums whitespace-nowrap ${
        compact ? 'text-[10px]' : 'text-[11px]'
      }`}
      style={{ color }}
    >
      <BitsDiamondIcon color={color} size={compact ? 11 : 12} />
      <span>{label}</span>
    </span>
  );
});
