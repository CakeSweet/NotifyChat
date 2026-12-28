import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  BellRing,
  Check,
  Search,
  Trash2,
} from 'lucide-react';
import {
  filterMessages,
  formatTimeLabel,
  orderMessages,
  type AppLanguage,
  type ChatMessage,
  type ChatPlatform,
  type ChatRole,
  type ChatSortOrder,
} from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';
import type { TwitchStatus } from '../shared/twitchIrc';
import type { YouTubeStatus } from '../shared/youtubeLive';
import type { KickStatus } from '../shared/kickLive';
import { PlatformIcon } from './PlatformIcon';
import { BitsBadge, RichChatText } from './RichChatText';

interface ChatFeedPanelProps {
  messages: ChatMessage[];
  unreadCount: number;
  twitchStatus: TwitchStatus;
  youtubeStatus: YouTubeStatus;
  kickStatus: KickStatus;
  loading: boolean;
  language: AppLanguage;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onClearMessages: () => Promise<void>;
  onMarkAsRead: (messageId?: string) => Promise<void>;
  onReplayAlert: (messageId: string) => Promise<void>;
  onTriggerTestAlert: () => Promise<void>;
}

const ROLE_FILTER_VALUES: Array<ChatRole | 'all'> = [
  'all',
  'viewer',
  'subscriber',
  'moderator',
];

const AWAY_FROM_LATEST_PX = 120;

export function ChatFeedPanel({
  messages,
  unreadCount,
  twitchStatus,
  youtubeStatus,
  kickStatus,
  loading,
  language,
  onDeleteMessage,
  onClearMessages,
  onMarkAsRead,
  onReplayAlert,
  onTriggerTestAlert,
}: ChatFeedPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<ChatRole | 'all'>('all');
  const [platformFilter, setPlatformFilter] = useState<ChatPlatform | 'all'>('all');
  const [sortOrder, setSortOrder] = useState<ChatSortOrder>('newest');
  const [isAwayFromLatest, setIsAwayFromLatest] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(0);
  const tr = getTranslations(language);

  const isAnyConnected =
    twitchStatus.state === 'connected' ||
    youtubeStatus.state === 'connected' ||
    kickStatus.state === 'connected';

  const visibleMessages = useMemo(() => {
    const filtered = filterMessages(messages, searchQuery, roleFilter, platformFilter);
    return orderMessages(filtered, sortOrder);
  }, [messages, searchQuery, roleFilter, platformFilter, sortOrder]);

  const updateScrollState = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    if (el.scrollHeight <= el.clientHeight + 8) {
      setIsAwayFromLatest(false);
      return;
    }
    if (sortOrder === 'newest') {
      setIsAwayFromLatest(el.scrollTop > AWAY_FROM_LATEST_PX);
    } else {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      setIsAwayFromLatest(distanceFromBottom > AWAY_FROM_LATEST_PX);
    }
  }, [sortOrder]);

  const jumpToLatest = useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      const el = listRef.current;
      if (!el) return;
      el.scrollTo({
        top: sortOrder === 'newest' ? 0 : el.scrollHeight,
        behavior,
      });
      setIsAwayFromLatest(false);
    },
    [sortOrder]
  );

  // When switching order, jump straight to the newest edge.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = sortOrder === 'newest' ? 0 : el.scrollHeight;
    setIsAwayFromLatest(false);
  }, [sortOrder]);

  // Keep the newest message visible when new messages arrive and user isn't browsing older history.
  useEffect(() => {
    const el = listRef.current;
    const prevCount = prevCountRef.current;
    prevCountRef.current = messages.length;
    if (!el || messages.length <= prevCount) {
      updateScrollState();
      return;
    }

    if (sortOrder === 'oldest') {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      if (prevCount === 0 || distanceFromBottom < AWAY_FROM_LATEST_PX) {
        el.scrollTop = el.scrollHeight;
        setIsAwayFromLatest(false);
      } else {
        setIsAwayFromLatest(true);
      }
    } else {
      if (prevCount === 0 || el.scrollTop < 48) {
        el.scrollTop = 0;
        setIsAwayFromLatest(false);
      } else {
        setIsAwayFromLatest(true);
      }
    }
  }, [messages.length, sortOrder, updateScrollState]);

  const handleToggleOrder = () => {
    setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'));
  };

  return (
    <section
      aria-labelledby="chat-feed-heading"
      className="app-card flex flex-col rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] overflow-hidden"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--app-border)] px-4 py-3">
        <div className="min-w-0">
          <h1
            id="chat-feed-heading"
            className="font-display text-base font-semibold text-slate-50"
          >
            {tr.feed.heading}
          </h1>
          <p className="text-[11px] text-slate-400 tabular-nums">
            {messages.length}{' '}
            {messages.length === 1 ? tr.feed.messageSingular : tr.feed.messagePlural}
            {unreadCount > 0 && (
              <span className="text-[var(--app-accent-text)] font-medium">
                {' '}
                {tr.feed.unreadSuffix(unreadCount)}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex flex-wrap items-center gap-0.5 rounded-lg bg-[var(--app-inset)] p-0.5 border border-[var(--app-border)]">
            {ROLE_FILTER_VALUES.map((filterValue) => {
              const active = roleFilter === filterValue;
              return (
                <button
                  key={filterValue}
                  type="button"
                  onClick={() => setRoleFilter(filterValue)}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                    active
                      ? 'bg-[var(--app-accent-soft)] text-[var(--app-accent-text)]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tr.feed.filters[filterValue]}
                </button>
              );
            })}
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void onMarkAsRead()}
              className="px-2.5 py-1 text-xs font-medium text-[var(--app-accent-text)] hover:text-white border border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] hover:bg-[var(--app-accent-soft-hover)] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              {tr.feed.markAllRead}
            </button>
          )}

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearMessages()}
              className="px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white border border-[var(--app-border-strong)] hover:border-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              {tr.feed.clearChat}
            </button>
          )}
        </div>
      </div>

      {/* Search, Platform Filter Tags & Order Toggle */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--app-border)] px-4 py-2 bg-[var(--app-toolbar)]">
        <div
          role="group"
          aria-label="Platform filter"
          data-testid="platform-filter-group"
          className="flex items-center gap-0.5 rounded-lg bg-[var(--app-inset)] p-0.5 border border-[var(--app-border)] shrink-0"
        >
          {(['all', 'twitch', 'youtube', 'kick'] as const).map((plat) => {
            const active = platformFilter === plat;
            return (
              <button
                key={plat}
                type="button"
                data-testid={`platform-filter-${plat}`}
                aria-pressed={active}
                onClick={() => setPlatformFilter(plat)}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                  active
                    ? 'bg-[var(--app-accent-soft)] text-[var(--app-accent-text)]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {plat !== 'all' && <PlatformIcon platform={plat} className="h-3 w-3" />}
                <span>
                  {plat === 'all'
                    ? tr.feed.platformAll
                    : plat === 'twitch'
                      ? tr.feed.platformTwitch
                      : plat === 'youtube'
                        ? tr.feed.platformYouTube
                        : tr.feed.platformKick}
                </span>
              </button>
            );
          })}
        </div>

        <label htmlFor="chat-search-input" className="sr-only">
          {tr.feed.searchLabel}
        </label>
        <div className="relative flex flex-1 min-w-[150px] items-center">
          <Search className="h-3.5 w-3.5 text-slate-500 pointer-events-none absolute left-2.5" />
          <input
            id="chat-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr.feed.searchPlaceholder}
            className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] py-1.5 pl-8 pr-3 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-[var(--app-accent-border)] focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={handleToggleOrder}
          data-testid="chat-sort-toggle"
          data-order={sortOrder}
          aria-label={tr.feed.sortToggleAria}
          title={tr.feed.sortToggleAria}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[var(--app-accent-border)] hover:text-[var(--app-accent-text)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
        >
          <ArrowDownUp className="h-3.5 w-3.5 text-[var(--app-accent-text)]" />
          <span>{sortOrder === 'newest' ? tr.feed.sortNewest : tr.feed.sortOldest}</span>
        </button>
      </div>

      {/* Compact Message List */}
      <div className="relative">
        <div
          ref={listRef}
          onScroll={updateScrollState}
          data-testid="chat-message-list"
          data-order={sortOrder}
          className="h-[clamp(300px,calc(100vh-370px),440px)] min-h-[260px] overflow-y-auto divide-y divide-[var(--app-border)]"
        >
          {loading ? (
            <div className="p-4 space-y-2.5" aria-label={tr.feed.loadingLabel}>
              {[1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="h-12 rounded-lg bg-[var(--app-inset)] animate-pulse"
                />
              ))}
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
              <p className="font-display text-sm font-medium text-slate-200">
                {messages.length === 0
                  ? isAnyConnected
                    ? tr.feed.heading
                    : tr.feed.waitingTitle
                  : tr.feed.noMatchTitle}
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-400">
                {messages.length === 0
                  ? isAnyConnected
                    ? tr.feed.listeningHint
                    : tr.feed.waitingHint
                  : tr.feed.noMatchHint}
              </p>
              {messages.length === 0 && (
                <button
                  type="button"
                  onClick={() => void onTriggerTestAlert()}
                  className="mt-3.5 inline-flex items-center gap-2 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-inset)] px-3.5 py-1.5 text-xs font-medium text-slate-100 hover:border-[var(--app-accent-border)] hover:text-[var(--app-accent-text)] transition-colors"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  <span>{tr.feed.sendTestAlert}</span>
                </button>
              )}
            </div>
          ) : (
            visibleMessages.map((msg) => {
              const isPriority = msg.tier === 'priority';
              const isUnread = !msg.read;
              return (
                <div
                  key={msg.id}
                  data-testid="chat-message-row"
                  data-unread={isUnread ? 'true' : 'false'}
                  className="chat-row-opt group flex items-start justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--app-row-hover)]"
                  style={
                    isUnread
                      ? { backgroundColor: 'var(--app-unread-bg)' }
                      : undefined
                  }
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <PlatformIcon
                        platform={msg.platform ?? 'twitch'}
                        className="h-3.5 w-3.5"
                      />
                      <span className="font-display text-xs sm:text-sm font-semibold text-slate-100">
                        {msg.author}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {tr.feed.roles[msg.role]}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span>{formatTimeLabel(msg.timestamp)}</span>
                      </span>
                      {isUnread && (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400 whitespace-nowrap">
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span>{tr.feed.unreadBadge}</span>
                        </span>
                      )}
                      {isPriority && (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--app-accent-text)] whitespace-nowrap">
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span>{tr.feed.priorityBadge}</span>
                        </span>
                      )}
                      {(msg.bits ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <BitsBadge
                            bits={msg.bits!}
                            label={tr.feed.bitsBadge(msg.bits!)}
                            compact
                          />
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[13px] leading-snug text-slate-200 break-words">
                      <RichChatText
                        text={msg.text}
                        emotes={msg.emotes}
                        bits={msg.bits}
                        emoteSize={20}
                      />
                    </p>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {isUnread && (
                      <button
                        type="button"
                        onClick={() => void onMarkAsRead(msg.id)}
                        aria-label={tr.feed.markReadAria(msg.author)}
                        title={tr.feed.markReadTitle}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-400 hover:bg-[var(--app-inset)] hover:text-emerald-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void onReplayAlert(msg.id)}
                      aria-label={tr.feed.replayAria(msg.author)}
                      title={tr.feed.replayTitle}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--app-inset)] hover:text-[var(--app-accent-text)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                    >
                      <BellRing className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteMessage(msg.id)}
                      aria-label={tr.feed.deleteAria(msg.author)}
                      title={tr.feed.deleteTitle}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--app-inset)] hover:text-rose-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {isAwayFromLatest && visibleMessages.length > 0 && (
          <button
            type="button"
            onClick={() => jumpToLatest('smooth')}
            data-testid="chat-jump-latest"
            className={`absolute left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full border border-[var(--app-accent-border)] bg-[var(--app-toolbar)]/95 px-3 py-1 text-xs font-medium text-[var(--app-accent-text)] shadow-lg backdrop-blur-sm hover:bg-[var(--app-accent-soft)] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
              sortOrder === 'newest' ? 'top-2.5' : 'bottom-2.5'
            }`}
          >
            {sortOrder === 'newest' ? (
              <ArrowUp className="h-3 w-3" />
            ) : (
              <ArrowDown className="h-3 w-3" />
            )}
            <span>{tr.feed.jumpToLatest}</span>
          </button>
        )}
      </div>
    </section>
  );
}
