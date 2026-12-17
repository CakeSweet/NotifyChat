import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, ExternalLink, RefreshCw } from 'lucide-react';
import type { Update } from '@tauri-apps/plugin-updater';
import type { AppLanguage } from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';

const RELEASES_API_URL =
  'https://api.github.com/repos/CakeSweet/NotifyChat/releases/latest';

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface UpdatePlatformInfo {
  os: 'windows' | 'linux' | 'other';
  arch: 'x64' | 'arm64';
  packageKind: 'exe' | 'appimage' | 'deb' | 'rpm' | 'unknown';
}

type UpdateState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | {
      kind: 'available';
      version: string;
      mode: 'auto-tauri' | 'auto-asset' | 'manual';
      assetUrl?: string;
      assetName?: string;
      url?: string;
    }
  | { kind: 'downloading'; percent: number }
  | { kind: 'installing' }
  | { kind: 'upToDate' }
  | { kind: 'error' };

interface UpdateButtonProps {
  language: AppLanguage;
  enabled: boolean;
}

function normalizeVersion(value: string | null | undefined): number[] {
  return String(value ?? '')
    .trim()
    .replace(/^v/i, '')
    .split(/[.+-]/)
    .map((part) => {
      const parsed = Number.parseInt(part, 10);
      return Number.isFinite(parsed) ? parsed : 0;
    });
}

function isNewerVersion(candidate: string, current: string): boolean {
  const a = normalizeVersion(candidate);
  const b = normalizeVersion(current);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    if (left > right) return true;
    if (left < right) return false;
  }
  return false;
}

async function getCurrentVersion(): Promise<string> {
  try {
    const { getVersion } = await import('@tauri-apps/api/app');
    return await getVersion();
  } catch {
    return '0.0.0';
  }
}

async function openExternal(url: string): Promise<void> {
  try {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function selectReleaseAsset(
  assets: GitHubReleaseAsset[],
  info: UpdatePlatformInfo | null
): { url: string; name: string } | null {
  const valid = assets.filter(
    (a): a is { name: string; browser_download_url: string } =>
      typeof a.name === 'string' &&
      typeof a.browser_download_url === 'string' &&
      a.browser_download_url.startsWith('https://github.com/CakeSweet/NotifyChat/releases/download/')
  );

  if (valid.length === 0 || !info) return null;

  if (info.os === 'windows') {
    const nsis = valid.find((a) => a.name.toLowerCase().endsWith('-setup.exe'));
    const anyExe = valid.find((a) => a.name.toLowerCase().endsWith('.exe'));
    const match = nsis ?? anyExe;
    return match ? { url: match.browser_download_url, name: match.name } : null;
  }

  if (info.os === 'linux') {
    const order: string[] =
      info.packageKind === 'deb'
        ? ['.deb', '.appimage', '.rpm']
        : info.packageKind === 'rpm'
          ? ['.rpm', '.appimage', '.deb']
          : ['.appimage', '.deb', '.rpm'];

    for (const ext of order) {
      const match = valid.find((a) => a.name.toLowerCase().endsWith(ext));
      if (match) {
        return { url: match.browser_download_url, name: match.name };
      }
    }
  }

  return null;
}

export function UpdateButton({ language, enabled }: UpdateButtonProps) {
  const tr = getTranslations(language);
  const [state, setState] = useState<UpdateState>({ kind: 'idle' });
  const [currentVersion, setCurrentVersion] = useState<string | null>(null);
  const updateRef = useRef<Update | null>(null);
  const mountedRef = useRef(true);
  const idleTimerRef = useRef<number | null>(null);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const scheduleIdle = useCallback(
    (delay: number) => {
      clearIdleTimer();
      idleTimerRef.current = window.setTimeout(() => {
        idleTimerRef.current = null;
        if (mountedRef.current) setState({ kind: 'idle' });
      }, delay);
    },
    [clearIdleTimer]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearIdleTimer();
      void updateRef.current?.close();
      updateRef.current = null;
    };
  }, [clearIdleTimer]);

  const checkForUpdate = useCallback(
    async (manual: boolean) => {
      if (!enabled) return;
      clearIdleTimer();
      setState({ kind: 'checking' });

      // Primary path: native Tauri updater (when latest.json + signature exist).
      try {
        await updateRef.current?.close();
        updateRef.current = null;

        const { check } = await import('@tauri-apps/plugin-updater');
        const update = await check({ timeout: 20000 });

        if (!mountedRef.current) {
          await update?.close();
          return;
        }

        if (update) {
          updateRef.current = update;
          setState({ kind: 'available', version: update.version, mode: 'auto-tauri' });
          return;
        }
      } catch (error) {
        console.warn('Native updater manifest unavailable, checking release assets', error);
      }

      // Automatic in-app installer fallback via GitHub Releases API.
      try {
        const response = await fetch(RELEASES_API_URL, {
          headers: { Accept: 'application/vnd.github+json' },
        });
        if (response.ok) {
          const release = (await response.json()) as {
            tag_name?: string;
            html_url?: string;
            assets?: GitHubReleaseAsset[];
          };
          const latest = String(release.tag_name ?? '').replace(/^v/i, '');
          const current = await getCurrentVersion();
          if (latest && isNewerVersion(latest, current)) {
            let platformInfo: UpdatePlatformInfo | null = null;
            try {
              const { invoke } = await import('@tauri-apps/api/core');
              platformInfo = await invoke<UpdatePlatformInfo>('get_update_platform_info');
            } catch {
              platformInfo = null;
            }

            const asset = selectReleaseAsset(release.assets ?? [], platformInfo);
            if (mountedRef.current) {
              if (asset) {
                setState({
                  kind: 'available',
                  version: latest,
                  mode: 'auto-asset',
                  assetUrl: asset.url,
                  assetName: asset.name,
                  url: release.html_url,
                });
              } else {
                setState({
                  kind: 'available',
                  version: latest,
                  mode: 'manual',
                  url: release.html_url,
                });
              }
            }
            return;
          }
        }
      } catch (error) {
        console.warn('Release check failed', error);
        if (manual && mountedRef.current) {
          setState({ kind: 'error' });
          return;
        }
      }

      if (!mountedRef.current) return;
      if (manual) {
        setState({ kind: 'upToDate' });
        scheduleIdle(4000);
      } else {
        setState({ kind: 'idle' });
      }
    },
    [enabled, clearIdleTimer, scheduleIdle]
  );

  useEffect(() => {
    if (!enabled) return;
    void getCurrentVersion().then((version) => {
      if (mountedRef.current) setCurrentVersion(version);
    });
    const timer = window.setTimeout(() => void checkForUpdate(false), 3000);
    return () => window.clearTimeout(timer);
  }, [enabled, checkForUpdate]);

  const installTauriUpdate = useCallback(async () => {
    const update = updateRef.current;
    if (!update) {
      void checkForUpdate(true);
      return;
    }

    setState({ kind: 'downloading', percent: 0 });
    try {
      let downloaded = 0;
      let total = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
          if (total > 0 && mountedRef.current) {
            setState({
              kind: 'downloading',
              percent: Math.min(99, Math.round((downloaded / total) * 100)),
            });
          }
        } else if (event.event === 'Finished') {
          if (mountedRef.current) setState({ kind: 'installing' });
        }
      });

      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    } catch (error) {
      console.error('Update install failed', error);
      if (mountedRef.current) setState({ kind: 'error' });
    }
  }, [checkForUpdate]);

  const installAssetUpdate = useCallback(async (assetUrl: string, assetName: string) => {
    setState({ kind: 'downloading', percent: 0 });
    let unlisten: (() => void) | null = null;
    try {
      const [{ listen }, { invoke }] = await Promise.all([
        import('@tauri-apps/api/event'),
        import('@tauri-apps/api/core'),
      ]);

      unlisten = await listen<{ stage: 'downloading' | 'installing'; percent: number }>(
        'release-update-progress',
        (event) => {
          if (!mountedRef.current) return;
          if (event.payload.stage === 'installing') {
            setState({ kind: 'installing' });
          } else {
            setState({ kind: 'downloading', percent: event.payload.percent });
          }
        }
      );

      await invoke('install_release_update', {
        url: assetUrl,
        fileName: assetName,
      });
    } catch (error) {
      console.error('Automatic release update failed', error);
      if (mountedRef.current) setState({ kind: 'error' });
    } finally {
      unlisten?.();
    }
  }, []);

  if (!enabled) return null;

  const busy =
    state.kind === 'checking' ||
    state.kind === 'downloading' ||
    state.kind === 'installing';

  let label = tr.updater.check;
  if (state.kind === 'checking') label = tr.updater.checking;
  else if (state.kind === 'available') {
    label =
      state.mode === 'manual'
        ? tr.updater.download(state.version)
        : tr.updater.available(state.version);
  } else if (state.kind === 'downloading') label = tr.updater.downloading(state.percent);
  else if (state.kind === 'installing') label = tr.updater.installing;
  else if (state.kind === 'upToDate') label = tr.updater.upToDate;
  else if (state.kind === 'error') label = tr.updater.error;

  const Icon =
    state.kind === 'upToDate'
      ? CheckCircle2
      : state.kind === 'error'
        ? AlertCircle
        : state.kind === 'available'
          ? state.mode === 'manual'
            ? ExternalLink
            : Download
          : RefreshCw;

  const tone =
    state.kind === 'available'
      ? 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-text)] hover:bg-[var(--app-accent-soft-hover)]'
      : state.kind === 'upToDate'
        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
        : state.kind === 'error'
          ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          : 'border-[var(--app-border)] bg-[var(--app-inset)] text-slate-300 hover:border-[var(--app-border-strong)] hover:text-white';

  return (
    <div className="inline-flex items-center gap-2">
      {currentVersion && (
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          {tr.updater.currentVersion(currentVersion)}
        </span>
      )}
      <button
        type="button"
        onClick={() => {
          if (state.kind === 'available') {
            if (state.mode === 'auto-tauri') {
              void installTauriUpdate();
            } else if (state.mode === 'auto-asset' && state.assetUrl && state.assetName) {
              void installAssetUpdate(state.assetUrl, state.assetName);
            } else if (state.url) {
              void openExternal(state.url);
            }
          } else if (!busy) {
            void checkForUpdate(true);
          }
        }}
        disabled={busy}
        title={tr.updater.check}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-wait disabled:opacity-80 ${tone}`}
      >
        <Icon className={`h-3.5 w-3.5 shrink-0 ${busy ? 'animate-spin' : ''}`} />
        <span className="whitespace-nowrap">{label}</span>
      </button>
    </div>
  );
}
