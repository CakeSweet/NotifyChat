import { useEffect, useState, type FormEvent } from 'react';
import { Radio, Unplug } from 'lucide-react';
import type { AppLanguage } from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';
import { normalizeTwitchChannel, type TwitchStatus } from '../shared/twitchIrc';
import { normalizeYouTubeTarget, type YouTubeStatus } from '../shared/youtubeLive';
import { normalizeKickChannel, type KickStatus } from '../shared/kickLive';
import { PlatformIcon } from './PlatformIcon';

interface StreamConnectPanelProps {
  twitchStatus: TwitchStatus;
  youtubeStatus: YouTubeStatus;
  kickStatus: KickStatus;
  language: AppLanguage;
  onConnectTwitch: (channel: string) => Promise<{ ok: boolean; error?: string }>;
  onDisconnectTwitch: () => Promise<void>;
  onConnectYouTube: (input: string) => Promise<{ ok: boolean; error?: string }>;
  onDisconnectYouTube: () => Promise<void>;
  onConnectKick: (input: string) => Promise<{ ok: boolean; error?: string }>;
  onDisconnectKick: () => Promise<void>;
}

export function StreamConnectPanel({
  twitchStatus,
  youtubeStatus,
  kickStatus,
  language,
  onConnectTwitch,
  onDisconnectTwitch,
  onConnectYouTube,
  onDisconnectYouTube,
  onConnectKick,
  onDisconnectKick,
}: StreamConnectPanelProps) {
  const [twInput, setTwInput] = useState(twitchStatus.channel || '');
  const [twSubmitting, setTwSubmitting] = useState(false);
  const [twError, setTwError] = useState<string | null>(null);

  const [ytInput, setYtInput] = useState(youtubeStatus.input || '');
  const [ytSubmitting, setYtSubmitting] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);

  const [kkInput, setKkInput] = useState(kickStatus.input || '');
  const [kkSubmitting, setKkSubmitting] = useState(false);
  const [kkError, setKkError] = useState<string | null>(null);

  const tr = getTranslations(language);

  useEffect(() => {
    if (twitchStatus.channel) {
      setTwInput(twitchStatus.channel);
    }
  }, [twitchStatus.channel]);

  useEffect(() => {
    if (youtubeStatus.input) {
      setYtInput(youtubeStatus.input);
    }
  }, [youtubeStatus.input]);

  useEffect(() => {
    if (kickStatus.input) {
      setKkInput(kickStatus.input);
    }
  }, [kickStatus.input]);

  const twConnected = twitchStatus.state === 'connected';
  const twConnecting = twitchStatus.state === 'connecting';

  const ytConnected = youtubeStatus.state === 'connected';
  const ytConnecting = youtubeStatus.state === 'connecting';
  const ytDisplayLabel = youtubeStatus.channelTitle || youtubeStatus.input || youtubeStatus.videoId;

  const kkConnected = kickStatus.state === 'connected';
  const kkConnecting = kickStatus.state === 'connecting';
  const kkDisplayLabel = kickStatus.channel || kickStatus.input || kickStatus.chatroomId;

  const handleTwitchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTwError(null);
    const parsed = normalizeTwitchChannel(twInput);
    if (parsed.valid === false) {
      setTwError(
        twInput.trim().length === 0
          ? tr.twitch.emptyChannelError
          : tr.twitch.invalidChannelError
      );
      return;
    }

    setTwSubmitting(true);
    const res = await onConnectTwitch(parsed.channel);
    setTwSubmitting(false);
    if (!res.ok) {
      setTwError(res.error ?? tr.twitch.connectFailedError);
    }
  };

  const handleYouTubeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setYtError(null);
    const parsed = normalizeYouTubeTarget(ytInput);
    if (parsed.valid === false) {
      setYtError(
        ytInput.trim().length === 0
          ? tr.youtube.emptyInputError
          : tr.youtube.invalidInputError
      );
      return;
    }

    setYtSubmitting(true);
    const res = await onConnectYouTube(parsed.input);
    setYtSubmitting(false);
    if (!res.ok) {
      setYtError(res.error ?? tr.youtube.connectFailedError);
    }
  };

  const handleKickSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setKkError(null);
    const parsed = normalizeKickChannel(kkInput);
    if (parsed.valid === false) {
      setKkError(
        kkInput.trim().length === 0
          ? tr.kick.emptyInputError
          : tr.kick.invalidInputError
      );
      return;
    }

    setKkSubmitting(true);
    const res = await onConnectKick(parsed.input);
    setKkSubmitting(false);
    if (!res.ok) {
      setKkError(res.error ?? tr.kick.connectFailedError);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      {/* Twitch Connection Card */}
      <section
        aria-labelledby="twitch-connect-heading"
        className="app-card rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-3.5 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <PlatformIcon platform="twitch" className="h-4 w-4" />
            <h2
              id="twitch-connect-heading"
              className="font-display text-sm sm:text-[15px] font-semibold text-slate-50 truncate"
            >
              {tr.twitch.heading}
            </h2>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0 max-w-[55%]">
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                twConnected
                  ? 'bg-emerald-400'
                  : twConnecting
                    ? 'bg-amber-400'
                    : twitchStatus.state === 'error'
                      ? 'bg-rose-400'
                      : 'bg-slate-500'
              }`}
              aria-hidden="true"
            />
            <span
              className={`truncate ${
                twConnected
                  ? 'text-emerald-300'
                  : twConnecting
                    ? 'text-amber-300'
                    : twitchStatus.state === 'error'
                      ? 'text-rose-300'
                      : 'text-slate-400'
              }`}
            >
              {twConnected
                ? tr.twitch.listeningTo(twitchStatus.channel)
                : twConnecting
                  ? tr.twitch.connectingTo(twitchStatus.channel)
                  : twitchStatus.state === 'error'
                    ? tr.twitch.connectionError
                    : tr.twitch.notConnected}
            </span>
          </span>
        </div>

        <form
          onSubmit={(e) => void handleTwitchSubmit(e)}
          className="flex flex-wrap sm:flex-nowrap items-center gap-2"
        >
          <label htmlFor="twitch-channel-input" className="sr-only">
            {tr.twitch.channelInputLabel}
          </label>
          <input
            id="twitch-channel-input"
            type="text"
            value={twInput}
            onChange={(e) => {
              setTwInput(e.target.value);
              if (twError) setTwError(null);
            }}
            placeholder={tr.twitch.channelPlaceholder}
            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-[var(--app-accent-border)] focus:outline-none"
          />

          <button
            type="submit"
            disabled={twSubmitting}
            className="inline-flex h-9 w-full sm:w-auto sm:min-w-[148px] items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 text-xs font-semibold text-[var(--app-accent-fg)] hover:bg-[var(--app-accent-hover)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent-hover)]"
          >
            <Radio className="h-3.5 w-3.5 shrink-0" />
            <span>
              {twSubmitting
                ? tr.twitch.connectingBtn
                : twConnected || twConnecting
                  ? tr.twitch.switchChannelBtn
                  : tr.twitch.connectBtn}
            </span>
          </button>

          {(twConnected || twConnecting) && (
            <button
              type="button"
              onClick={() => void onDisconnectTwitch()}
              aria-label={tr.twitch.disconnectBtn}
              title={tr.twitch.disconnectBtn}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-inset)] px-2.5 text-xs font-medium text-slate-200 hover:border-rose-500/50 hover:text-rose-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              <Unplug className="h-3.5 w-3.5" />
              <span className="hidden sm:inline xl:hidden">{tr.twitch.disconnectBtn}</span>
            </button>
          )}
        </form>

        {(twError || (twitchStatus.state === 'error' && twitchStatus.error)) && (
          <p role="alert" className="mt-2 text-xs text-rose-400">
            {twError || twitchStatus.error}
          </p>
        )}
      </section>

      {/* YouTube Connection Card */}
      <section
        aria-labelledby="youtube-connect-heading"
        className="app-card rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-3.5 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <PlatformIcon platform="youtube" className="h-4 w-4" />
            <h2
              id="youtube-connect-heading"
              className="font-display text-sm sm:text-[15px] font-semibold text-slate-50 truncate"
            >
              {tr.youtube.heading}
            </h2>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0 max-w-[55%]">
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                ytConnected
                  ? 'bg-emerald-400'
                  : ytConnecting
                    ? 'bg-amber-400'
                    : youtubeStatus.state === 'error'
                      ? 'bg-rose-400'
                      : 'bg-slate-500'
              }`}
              aria-hidden="true"
            />
            <span
              className={`truncate ${
                ytConnected
                  ? 'text-emerald-300'
                  : ytConnecting
                    ? 'text-amber-300'
                    : youtubeStatus.state === 'error'
                      ? 'text-rose-300'
                      : 'text-slate-400'
              }`}
            >
              {ytConnected
                ? tr.youtube.listeningTo(ytDisplayLabel)
                : ytConnecting
                  ? tr.youtube.connectingTo(ytDisplayLabel)
                  : youtubeStatus.state === 'error'
                    ? tr.youtube.connectionError
                    : tr.youtube.notConnected}
            </span>
          </span>
        </div>

        <form
          onSubmit={(e) => void handleYouTubeSubmit(e)}
          className="flex flex-wrap sm:flex-nowrap items-center gap-2"
        >
          <label htmlFor="youtube-channel-input" className="sr-only">
            {tr.youtube.channelInputLabel}
          </label>
          <input
            id="youtube-channel-input"
            type="text"
            value={ytInput}
            onChange={(e) => {
              setYtInput(e.target.value);
              if (ytError) setYtError(null);
            }}
            placeholder={tr.youtube.channelPlaceholder}
            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-[var(--app-accent-border)] focus:outline-none"
          />

          <button
            type="submit"
            disabled={ytSubmitting}
            className="inline-flex h-9 w-full sm:w-auto sm:min-w-[148px] items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 text-xs font-semibold text-[var(--app-accent-fg)] hover:bg-[var(--app-accent-hover)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent-hover)]"
          >
            <Radio className="h-3.5 w-3.5 shrink-0" />
            <span>
              {ytSubmitting
                ? tr.youtube.connectingBtn
                : ytConnected || ytConnecting
                  ? tr.youtube.switchChannelBtn
                  : tr.youtube.connectBtn}
            </span>
          </button>

          {(ytConnected || ytConnecting) && (
            <button
              type="button"
              onClick={() => void onDisconnectYouTube()}
              aria-label={tr.youtube.disconnectBtn}
              title={tr.youtube.disconnectBtn}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-inset)] px-2.5 text-xs font-medium text-slate-200 hover:border-rose-500/50 hover:text-rose-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              <Unplug className="h-3.5 w-3.5" />
              <span className="hidden sm:inline xl:hidden">{tr.youtube.disconnectBtn}</span>
            </button>
          )}
        </form>

        {(ytError || (youtubeStatus.state === 'error' && youtubeStatus.error)) && (
          <p role="alert" className="mt-2 text-xs text-rose-400">
            {ytError || youtubeStatus.error}
          </p>
        )}
      </section>

      {/* Kick Connection Card */}
      <section
        aria-labelledby="kick-connect-heading"
        className="app-card rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-3.5 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <PlatformIcon platform="kick" className="h-4 w-4" />
            <h2
              id="kick-connect-heading"
              className="font-display text-sm sm:text-[15px] font-semibold text-slate-50 truncate"
            >
              {tr.kick.heading}
            </h2>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0 max-w-[55%]">
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                kkConnected
                  ? 'bg-emerald-400'
                  : kkConnecting
                    ? 'bg-amber-400'
                    : kickStatus.state === 'error'
                      ? 'bg-rose-400'
                      : 'bg-slate-500'
              }`}
              aria-hidden="true"
            />
            <span
              className={`truncate ${
                kkConnected
                  ? 'text-emerald-300'
                  : kkConnecting
                    ? 'text-amber-300'
                    : kickStatus.state === 'error'
                      ? 'text-rose-300'
                      : 'text-slate-400'
              }`}
            >
              {kkConnected
                ? tr.kick.listeningTo(kkDisplayLabel)
                : kkConnecting
                  ? tr.kick.connectingTo(kkDisplayLabel)
                  : kickStatus.state === 'error'
                    ? tr.kick.connectionError
                    : tr.kick.notConnected}
            </span>
          </span>
        </div>

        <form
          onSubmit={(e) => void handleKickSubmit(e)}
          className="flex flex-wrap sm:flex-nowrap items-center gap-2"
        >
          <label htmlFor="kick-channel-input" className="sr-only">
            {tr.kick.channelInputLabel}
          </label>
          <input
            id="kick-channel-input"
            type="text"
            value={kkInput}
            onChange={(e) => {
              setKkInput(e.target.value);
              if (kkError) setKkError(null);
            }}
            placeholder={tr.kick.channelPlaceholder}
            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-[var(--app-accent-border)] focus:outline-none"
          />

          <button
            type="submit"
            disabled={kkSubmitting}
            className="inline-flex h-9 w-full sm:w-auto sm:min-w-[148px] items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 text-xs font-semibold text-[var(--app-accent-fg)] hover:bg-[var(--app-accent-hover)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent-hover)]"
          >
            <Radio className="h-3.5 w-3.5 shrink-0" />
            <span>
              {kkSubmitting
                ? tr.kick.connectingBtn
                : kkConnected || kkConnecting
                  ? tr.kick.switchChannelBtn
                  : tr.kick.connectBtn}
            </span>
          </button>

          {(kkConnected || kkConnecting) && (
            <button
              type="button"
              onClick={() => void onDisconnectKick()}
              aria-label={tr.kick.disconnectBtn}
              title={tr.kick.disconnectBtn}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-inset)] px-2.5 text-xs font-medium text-slate-200 hover:border-rose-500/50 hover:text-rose-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              <Unplug className="h-3.5 w-3.5" />
              <span className="hidden sm:inline xl:hidden">{tr.kick.disconnectBtn}</span>
            </button>
          )}
        </form>

        {(kkError || (kickStatus.state === 'error' && kickStatus.error)) && (
          <p role="alert" className="mt-2 text-xs text-rose-400">
            {kkError || kickStatus.error}
          </p>
        )}
      </section>
    </div>
  );
}
