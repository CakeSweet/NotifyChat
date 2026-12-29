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
  | { kind: 'error'; detail?: string };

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

  const fetchPlatformInfo = useCallback(async (): Promise<UpdatePlatformInfo | null> => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<UpdatePlatformInfo>('get_update_platform_info');
    } catch {
      return null;
    }
  }, []);

  const checkGitHubRelease = useCallback(
    async (
      platformInfo: UpdatePlatformInfo | null
    ): Promise<
      | {
          status: 'available';
          version: string;
          asset: { url: string; name: string } | null;
          url?: string;
        }
      | { status: 'upToDate' }
      | { status: 'error' }
    > => {
      try {
        let releaseText: string | null = null;
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          releaseText = await invoke<string>('fetch_latest_release');
        } catch (nativeFetchError) {
          console.warn('Native GitHub release fetch failed, falling back to fetch()', nativeFetchError);
          const response = await fetch(RELEASES_API_URL, {
            cache: 'no-store',
            headers: { Accept: 'application/vnd.github+json' },
          });
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          releaseText = await response.text();
        }

        const release = JSON.parse(releaseText) as {
          tag_name?: string;
          html_url?: string;
          assets?: GitHubReleaseAsset[];
        };
        const latest = String(release.tag_name ?? '').replace(/^v/i, '');
        const current = await getCurrentVersion();

        if (latest && isNewerVersion(latest, current)) {
          const asset = selectReleaseAsset(release.assets ?? [], platformInfo);
          return { status: 'available', version: latest, asset, url: release.html_url };
        }

        return { status: 'upToDate' };
      } catch (error) {
        console.warn('Release check failed', error);
        return { status: 'error' };
      }
    },
    []
  );

  const checkNativeUpdater = useCallback(async (): Promise<
    | { status: 'available'; update: Update }
    | { status: 'upToDate' }
    | { status: 'error' }
  > => {
    try {
      await updateRef.current?.close();
      updateRef.current = null;

      const { check } = await import('@tauri-apps/plugin-updater');
      const update = await check({ timeout: 20000 });

      if (!mountedRef.current) {
        await update?.close();
        return { status: 'upToDate' };
      }

      if (update) {
        return { status: 'available', update };
      }
      return { status: 'upToDate' };
    } catch (error) {
      console.warn('Native updater manifest unavailable, checking release assets', error);
      return { status: 'error' };
    }
  }, []);

  const checkForUpdate = useCallback(
    async (manual: boolean) => {
      if (!enabled) return;
      clearIdleTimer();
      setState({ kind: 'checking' });

      const platformInfo = await fetchPlatformInfo();
      const preferAssetInstaller =
        platformInfo?.os === 'linux' &&
        (platformInfo.packageKind === 'rpm' || platformInfo.packageKind === 'deb');

      const applyGitHubResult = (
        result: Awaited<ReturnType<typeof checkGitHubRelease>>
      ): boolean => {
        if (result.status !== 'available' || !mountedRef.current) return false;
        if (result.asset) {
          setState({
            kind: 'available',
            version: result.version,
            mode: 'auto-asset',
            assetUrl: result.asset.url,
            assetName: result.asset.name,
            url: result.url,
          });
        } else {
          setState({
            kind: 'available',
            version: result.version,
            mode: 'manual',
            url: result.url,
          });
        }
        return true;
      };

      if (preferAssetInstaller) {
        // On Linux .rpm/.deb, Tauri's native updater cannot prompt pkexec for root install;
        // prefer GitHub Releases asset installer first.
        const releaseResult = await checkGitHubRelease(platformInfo);
        if (!mountedRef.current) return;
        if (applyGitHubResult(releaseResult)) return;
        if (releaseResult.status === 'upToDate') {
          if (manual) {
            setState({ kind: 'upToDate' });
            scheduleIdle(4000);
          } else {
            setState({ kind: 'idle' });
          }
          return;
        }

        const nativeResult = await checkNativeUpdater();
        if (!mountedRef.current) return;
        if (nativeResult.status === 'available') {
          updateRef.current = nativeResult.update;
          setState({
            kind: 'available',
            version: nativeResult.update.version,
            mode: 'auto-tauri',
          });
          return;
        }
        if (nativeResult.status === 'upToDate') {
          if (manual) {
            setState({ kind: 'upToDate' });
            scheduleIdle(4000);
          } else {
            setState({ kind: 'idle' });
          }
          return;
        }
        setState(manual ? { kind: 'error' } : { kind: 'idle' });
        return;
      }

      // Primary path for Windows (.exe) and Linux AppImage: native Tauri updater.
      const nativeResult = await checkNativeUpdater();
      if (!mountedRef.current) return;
      if (nativeResult.status === 'available') {
        updateRef.current = nativeResult.update;
        setState({
          kind: 'available',
          version: nativeResult.update.version,
          mode: 'auto-tauri',
        });
        return;
      }

      // Fallback / freshness check via GitHub Releases API.
      const releaseResult = await checkGitHubRelease(platformInfo);
      if (!mountedRef.current) return;
      if (applyGitHubResult(releaseResult)) return;

      if (releaseResult.status === 'upToDate' || nativeResult.status === 'upToDate') {
        if (manual) {
          setState({ kind: 'upToDate' });
          scheduleIdle(4000);
        } else {
          setState({ kind: 'idle' });
        }
      } else {
        setState(manual ? { kind: 'error' } : { kind: 'idle' });
      }
    },
    [
      enabled,
      clearIdleTimer,
      scheduleIdle,
      fetchPlatformInfo,
      checkGitHubRelease,
      checkNativeUpdater,
    ]
  );

  useEffect(() => {
    if (!enabled) return;
    void getCurrentVersion().then((version) => {
      if (mountedRef.current) setCurrentVersion(version);
    });
    const timer = window.setTimeout(() => void checkForUpdate(false), 3000);
    return () => window.clearTimeout(timer);
  }, [enabled, checkForUpdate]);

  const installAssetUpdate = useCallback(
    async (assetUrl: string, assetName: string, fallbackUrl?: string, version?: string) => {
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
        const message = String(error ?? '');
        if (
          fallbackUrl &&
          version &&
          (message.includes('pkexec') || message.includes('Unsupported'))
        ) {
          if (mountedRef.current) {
            setState({
              kind: 'available',
              version,
              mode: 'manual',
              url: fallbackUrl,
            });
          }
          await openExternal(fallbackUrl);
          return;
        }
        if (mountedRef.current) setState({ kind: 'error', detail: message });
      } finally {
        unlisten?.();
      }
    },
    []
  );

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

      const platformInfo = await fetchPlatformInfo();
      if (platformInfo?.os !== 'windows') {
        const { relaunch } = await import('@tauri-apps/plugin-process');
        await relaunch();
      }
    } catch (error) {
      console.error('Native update install failed, trying release asset fallback', error);
      const platformInfo = await fetchPlatformInfo();
      const releaseResult = await checkGitHubRelease(platformInfo);
      if (releaseResult.status === 'available' && releaseResult.asset) {
        await installAssetUpdate(
          releaseResult.asset.url,
          releaseResult.asset.name,
          releaseResult.url,
          releaseResult.version
        );
        return;
      }
      if (releaseResult.status === 'available' && releaseResult.url) {
        if (mountedRef.current) {
          setState({
            kind: 'available',
            version: releaseResult.version,
            mode: 'manual',
            url: releaseResult.url,
          });
        }
        return;
      }
      if (mountedRef.current) {
        setState({ kind: 'error', detail: String(error ?? '') });
      }
    }
  }, [checkForUpdate, fetchPlatformInfo, checkGitHubRelease, installAssetUpdate]);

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
      ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-[var(--app-accent-fg)] hover:bg-[var(--app-accent-hover)] shadow-sm font-semibold'
      : state.kind === 'upToDate'
        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 font-medium'
        : state.kind === 'error'
          ? 'border-rose-500/40 bg-rose-500/15 text-rose-300 font-medium'
          : 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-text)] hover:bg-[var(--app-accent-soft-hover)] font-semibold';

  return (
    <div className="inline-flex items-center gap-2">
      {currentVersion && (
        <span className="font-mono text-[11px] font-medium text-slate-300 tabular-nums">
          {tr.updater.currentVersion(currentVersion)}
        </span>
      )}
      <button
        type="button"
        data-testid="update-button"
        onClick={() => {
          if (state.kind === 'available') {
            if (state.mode === 'auto-tauri') {
              void installTauriUpdate();
            } else if (state.mode === 'auto-asset' && state.assetUrl && state.assetName) {
              void installAssetUpdate(state.assetUrl, state.assetName, state.url, state.version);
            } else if (state.url) {
              void openExternal(state.url);
            }
          } else if (!busy) {
            void checkForUpdate(true);
          }
        }}
        disabled={busy}
        title={state.kind === 'error' && state.detail ? state.detail : tr.updater.check}
        className={`relative inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors disabled:cursor-wait disabled:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${tone}`}
      >
        <Icon className={`h-3.5 w-3.5 shrink-0 ${busy ? 'animate-spin' : ''}`} />
        <span className="whitespace-nowrap">{label}</span>
        {state.kind === 'available' && (
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0"
          />
        )}
      </button>
    </div>
  );
}
