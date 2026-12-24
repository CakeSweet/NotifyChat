import { Bell, Volume2 } from 'lucide-react';
import {
  DEFAULT_CUSTOM_SCALE,
  DEFAULT_CUSTOM_WIDTH,
  clampCustomScale,
  clampCustomWidth,
  formatTimeLabel,
  resolveEffectiveOverlayPosition,
  type AppLanguage,
  type OverlayAlertItem,
  type OverlayConfig,
} from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';
import { PlatformIcon } from './PlatformIcon';
import { BitsBadge, RichChatText } from './RichChatText';

interface OverlayRendererProps {
  alerts: OverlayAlertItem[];
  config: OverlayConfig;
  language?: AppLanguage;
  compact?: boolean;
  fixed?: boolean;
}

function getPositionClasses(position: OverlayConfig['position'], compact: boolean): string {
  const inset = compact ? 'p-3' : 'p-6';
  switch (position) {
    case 'top-left':
      return `top-0 left-0 items-start justify-start ${inset}`;
    case 'top-right':
      return `top-0 right-0 items-end justify-start ${inset}`;
    case 'bottom-right':
      return `bottom-0 right-0 items-end justify-end ${inset}`;
    case 'bottom-left':
    default:
      return `bottom-0 left-0 items-start justify-end ${inset}`;
  }
}

function getCardThemeClasses(theme: OverlayConfig['theme'], isPriority: boolean): string {
  if (theme === 'high-contrast') {
    return isPriority
      ? 'bg-neutral-950 text-white border border-[var(--app-accent)] shadow-xl'
      : 'bg-neutral-950 text-white border border-neutral-600 shadow-xl';
  }
  if (theme === 'frosted-glass') {
    return isPriority
      ? 'bg-[var(--app-glass-bg)] backdrop-blur-md text-slate-50 border border-[var(--app-accent-border)] shadow-xl'
      : 'bg-[var(--app-glass-bg)] backdrop-blur-md text-slate-50 border border-[var(--app-glass-border)] shadow-xl';
  }
  return isPriority
    ? 'bg-[var(--app-surface)] text-slate-50 border border-[var(--app-accent-border)] shadow-xl'
    : 'bg-[var(--app-surface)] text-slate-50 border border-[var(--app-border-strong)] shadow-xl';
}

export function OverlayRenderer({
  alerts,
  config,
  language = 'en',
  compact = false,
  fixed = false,
}: OverlayRendererProps) {
  const tr = getTranslations(language);
  const isCustom = config.position === 'custom';
  const customPos = isCustom ? resolveEffectiveOverlayPosition(config) : null;
  const customWidth = isCustom
    ? clampCustomWidth(config.customWidth ?? DEFAULT_CUSTOM_WIDTH)
    : undefined;
  const customScale = isCustom
    ? clampCustomScale(config.customScale ?? DEFAULT_CUSTOM_SCALE)
    : 1;
  const maxWidthClass = isCustom ? '' : compact ? 'max-w-[280px]' : 'max-w-[420px]';
  const positionClasses = getPositionClasses(config.position, compact);
  const customAlignClass = customPos
    ? customPos.x < 33.3
      ? 'items-start'
      : customPos.x > 66.7
        ? 'items-end'
        : 'items-center'
    : '';
  const customStackClass = customPos
    ? customPos.y > 50
      ? 'flex-col-reverse'
      : 'flex-col'
    : 'flex-col';

  const cards = alerts.map((alert) => {
    const isPriority = alert.tier === 'priority';
    const cardClasses = getCardThemeClasses(config.theme, isPriority);

    return (
      <article
        key={alert.id}
        data-testid="overlay-alert-card"
        className={`animate-overlay-enter w-full ${maxWidthClass} rounded-xl ${
          compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5'
        } ${cardClasses}`}
      >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  data-testid="overlay-platform-icon"
                  data-platform={alert.platform ?? 'system'}
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                    alert.platform
                      ? 'bg-[var(--app-inset)]/80'
                      : isPriority
                        ? 'bg-[var(--app-accent-soft)] text-[var(--app-accent-text)]'
                        : 'bg-[var(--app-inset)] text-slate-300'
                  }`}
                >
                  {alert.platform ? (
                    <PlatformIcon platform={alert.platform} className="h-4 w-4" />
                  ) : isPriority ? (
                    <Bell className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </span>
                <span
                  className={`truncate font-display font-semibold tracking-tight ${
                    compact ? 'text-sm' : 'text-base'
                  }`}
                >
                  {alert.author}
                </span>
              </div>

              {(config.showRoleLabel || config.showTimestamp) && (
                <div className="flex items-center gap-1.5 text-xs text-slate-400 shrink-0">
                  {config.showRoleLabel && (
                    <span className={isPriority ? 'text-[var(--app-accent-text)] font-medium' : ''}>
                      {isPriority ? tr.feed.priorityBadge : tr.feed.roles[alert.role]}
                    </span>
                  )}
                  {config.showRoleLabel && config.showTimestamp && (
                    <span aria-hidden="true">·</span>
                  )}
                  {config.showTimestamp && (
                    <span className="font-mono tabular-nums">
                      {formatTimeLabel(alert.createdAt)}
                    </span>
                  )}
                </div>
              )}
            </div>

            <p
              className={`mt-1.5 leading-snug text-slate-100 break-words ${
                compact ? 'text-xs' : 'text-sm'
              }`}
            >
              {(alert.bits ?? 0) > 0 && (
                <span className="mr-1.5 inline-flex align-middle">
                  <BitsBadge
                    bits={alert.bits!}
                    label={tr.feed.bitsBadge(alert.bits!)}
                    compact={compact}
                  />
                </span>
              )}
              <RichChatText
                text={alert.text}
                emotes={alert.emotes}
                bits={alert.bits}
                emoteSize={compact ? 18 : 22}
                eager
              />
            </p>
          </article>
        );
      });

  if (isCustom && customPos) {
    return (
      <div
        data-testid="live-overlay-layer"
        data-position={config.position}
        data-pos-x={customPos.x}
        data-pos-y={customPos.y}
        data-width={customWidth}
        data-scale={customScale}
        data-theme={config.theme}
        className={`pointer-events-none ${
          fixed ? 'fixed z-50' : 'absolute'
        } inset-0`}
      >
        <div
          style={{
            left: `${customPos.x}%`,
            top: `${customPos.y}%`,
            width: `${customWidth}px`,
            maxWidth: '100vw',
            transform: `translate(-${customPos.x}%, -${customPos.y}%) scale(${customScale})`,
            transformOrigin: `${customPos.x}% ${customPos.y}%`,
          }}
          className={`absolute flex gap-2.5 ${customStackClass} ${customAlignClass}`}
        >
          {cards}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="live-overlay-layer"
      data-position={config.position}
      data-theme={config.theme}
      className={`pointer-events-none ${
        fixed ? 'fixed z-50' : 'absolute'
      } inset-0 flex flex-col gap-2.5 ${positionClasses}`}
    >
      {cards}
    </div>
  );
}
