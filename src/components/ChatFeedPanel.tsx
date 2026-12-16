import { useMemo, useState } from 'react';
import { BellRing, Check, Search, Trash2 } from 'lucide-react';
import {
  filterMessages,
  formatTimeLabel,
  type AppLanguage,
  type ChatMessage,
  type ChatRole,
} from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';
import type { TwitchStatus } from '../shared/twitchIrc';

interface ChatFeedPanelProps {
  messages: ChatMessage[];
  unreadCount: number;
  twitchStatus: TwitchStatus;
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

export function ChatFeedPanel({
  messages,
  unreadCount,
  twitchStatus,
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
  const tr = getTranslations(language);

  const visibleMessages = useMemo(
    () => filterMessages(messages, searchQuery, roleFilter),
    [messages, searchQuery, roleFilter]
  );

  return (
    <section
      aria-labelledby="chat-feed-heading"
      className="app-card flex flex-col rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] overflow-hidden"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--app-border)] px-5 py-4">
        <div>
          <h1 id="chat-feed-heading" className="font-display text-lg font-semibold text-slate-50">
            {tr.feed.heading}
          </h1>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--app-inset)] p-1 border border-[var(--app-border)]">
            {ROLE_FILTER_VALUES.map((filterValue) => {
              const active = roleFilter === filterValue;
              return (
                <button
                  key={filterValue}
                  type="button"
                  onClick={() => setRoleFilter(filterValue)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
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
              className="px-3 py-1.5 text-xs font-medium text-[var(--app-accent-text)] hover:text-white border border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] hover:bg-[var(--app-accent-soft-hover)] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              {tr.feed.markAllRead}
            </button>
          )}

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearMessages()}
              className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white border border-[var(--app-border-strong)] hover:border-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              {tr.feed.clearChat}
            </button>
          )}
        </div>
      </div>

      {/* Search bar */}
      <div className="border-b border-[var(--app-border)] px-5 py-2.5 bg-[var(--app-toolbar)]">
        <label htmlFor="chat-search-input" className="sr-only">
          {tr.feed.searchLabel}
        </label>
        <div className="relative flex items-center">
          <Search className="h-4 w-4 text-slate-500 pointer-events-none absolute left-3" />
          <input
            id="chat-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr.feed.searchPlaceholder}
            className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[var(--app-accent-border)] focus:outline-none"
          />
        </div>
      </div>

      {/* Message List */}
      <div
        data-testid="chat-message-list"
        className="flex-1 min-h-[420px] max-h-[680px] overflow-y-auto divide-y divide-[var(--app-border)]"
      >
        {loading ? (
          <div className="p-5 space-y-3" aria-label={tr.feed.loadingLabel}>
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-14 rounded-lg bg-[var(--app-inset)] animate-pulse" />
            ))}
          </div>
        ) : visibleMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
            <p className="font-display text-base font-medium text-slate-200">
              {messages.length === 0
                ? twitchStatus.state === 'connected'
                  ? tr.twitch.listeningTo(twitchStatus.channel)
                  : tr.feed.waitingTitle
                : tr.feed.noMatchTitle}
            </p>
            <p className="mt-1.5 max-w-md text-sm text-slate-400">
              {messages.length === 0
                ? twitchStatus.state === 'connected'
                  ? tr.feed.listeningHint
                  : tr.feed.waitingHint
                : tr.feed.noMatchHint}
            </p>
            {messages.length === 0 && (
              <button
                type="button"
                onClick={() => void onTriggerTestAlert()}
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-inset)] px-4 py-2 text-xs font-medium text-slate-100 hover:border-[var(--app-accent-border)] hover:text-[var(--app-accent-text)] transition-colors"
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
                className="group flex items-start justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[var(--app-row-hover)]"
                style={
                  isUnread
                    ? { backgroundColor: 'var(--app-unread-bg)' }
                    : undefined
                }
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-display text-sm font-semibold text-slate-100">
                      {msg.author}
                    </span>
                    <span className="text-xs text-slate-400">
                      {tr.feed.roles[msg.role]}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span>{formatTimeLabel(msg.timestamp)}</span>
                    </span>
                    {isUnread && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 whitespace-nowrap">
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span>{tr.feed.unreadBadge}</span>
                      </span>
                    )}
                    {isPriority && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--app-accent-text)] whitespace-nowrap">
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span>{tr.feed.priorityBadge}</span>
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-slate-200 break-words">
                    {msg.text}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {isUnread && (
                    <button
                      type="button"
                      onClick={() => void onMarkAsRead(msg.id)}
                      aria-label={tr.feed.markReadAria(msg.author)}
                      title={tr.feed.markReadTitle}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-emerald-400 hover:bg-[var(--app-inset)] hover:text-emerald-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void onReplayAlert(msg.id)}
                    aria-label={tr.feed.replayAria(msg.author)}
                    title={tr.feed.replayTitle}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--app-inset)] hover:text-[var(--app-accent-text)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                  >
                    <BellRing className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteMessage(msg.id)}
                    aria-label={tr.feed.deleteAria(msg.author)}
                    title={tr.feed.deleteTitle}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--app-inset)] hover:text-rose-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
