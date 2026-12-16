import { useEffect, useState, type FormEvent } from 'react';
import { Radio, Unplug } from 'lucide-react';
import type { AppLanguage } from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';
import { normalizeTwitchChannel, type TwitchStatus } from '../shared/twitchIrc';

interface TwitchConnectBarProps {
  twitchStatus: TwitchStatus;
  language: AppLanguage;
  onConnect: (channel: string) => Promise<{ ok: boolean; error?: string }>;
  onDisconnect: () => Promise<void>;
}

export function TwitchConnectBar({
  twitchStatus,
  language,
  onConnect,
  onDisconnect,
}: TwitchConnectBarProps) {
  const [channelInput, setChannelInput] = useState(twitchStatus.channel || '');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const tr = getTranslations(language);

  useEffect(() => {
    if (twitchStatus.channel) {
      setChannelInput(twitchStatus.channel);
    }
  }, [twitchStatus.channel]);

  const isConnected = twitchStatus.state === 'connected';
  const isConnecting = twitchStatus.state === 'connecting';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = normalizeTwitchChannel(channelInput);
    if (parsed.valid === false) {
      setFormError(
        channelInput.trim().length === 0
          ? tr.twitch.emptyChannelError
          : tr.twitch.invalidChannelError
      );
      return;
    }

    setSubmitting(true);
    const res = await onConnect(parsed.channel);
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error ?? tr.twitch.connectFailedError);
    }
  };

  return (
    <section
      aria-labelledby="twitch-connect-heading"
      className="app-card rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-5 py-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2
              id="twitch-connect-heading"
              className="font-display text-base font-semibold text-slate-50"
            >
              {tr.twitch.heading}
            </h2>

            <span className="inline-flex items-center gap-1.5 text-xs font-medium">
              <span
                className={`h-2 w-2 rounded-full ${
                  isConnected
                    ? 'bg-emerald-400'
                    : isConnecting
                      ? 'bg-amber-400'
                      : twitchStatus.state === 'error'
                        ? 'bg-rose-400'
                        : 'bg-slate-500'
                }`}
                aria-hidden="true"
              />
              <span
                className={
                  isConnected
                    ? 'text-emerald-300'
                    : isConnecting
                      ? 'text-amber-300'
                      : twitchStatus.state === 'error'
                        ? 'text-rose-300'
                        : 'text-slate-400'
                }
              >
                {isConnected
                  ? tr.twitch.listeningTo(twitchStatus.channel)
                  : isConnecting
                    ? tr.twitch.connectingTo(twitchStatus.channel)
                    : twitchStatus.state === 'error'
                      ? tr.twitch.connectionError
                      : tr.twitch.notConnected}
              </span>
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            {tr.twitch.subtitle}
          </p>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 lg:min-w-[420px]"
        >
          <label htmlFor="twitch-channel-input" className="sr-only">
            {tr.twitch.channelInputLabel}
          </label>
          <input
            id="twitch-channel-input"
            type="text"
            value={channelInput}
            onChange={(e) => {
              setChannelInput(e.target.value);
              if (formError) setFormError(null);
            }}
            placeholder={tr.twitch.channelPlaceholder}
            className="min-w-0 flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[var(--app-accent-border)] focus:outline-none"
          />

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-[var(--app-accent-fg)] hover:bg-[var(--app-accent-hover)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent-hover)]"
          >
            <Radio className="h-3.5 w-3.5" />
            <span>
              {submitting
                ? tr.twitch.connectingBtn
                : isConnected || isConnecting
                  ? tr.twitch.switchChannelBtn
                  : tr.twitch.connectBtn}
            </span>
          </button>

          {(isConnected || isConnecting) && (
            <button
              type="button"
              onClick={() => void onDisconnect()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-inset)] px-3 py-2 text-xs font-medium text-slate-200 hover:border-rose-500/50 hover:text-rose-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              <Unplug className="h-3.5 w-3.5" />
              <span>{tr.twitch.disconnectBtn}</span>
            </button>
          )}
        </form>
      </div>

      {(formError || (twitchStatus.state === 'error' && twitchStatus.error)) && (
        <p role="alert" className="mt-2.5 text-xs text-rose-400">
          {formError || twitchStatus.error}
        </p>
      )}
    </section>
  );
}
