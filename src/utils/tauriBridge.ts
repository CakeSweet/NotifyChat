import type {
  AppLanguage,
  AppTheme,
  OverlayAlertItem,
  OverlayConfig,
} from '../shared/chatLogic';

export interface OverlayToastPayload {
  alert: OverlayAlertItem;
  config: OverlayConfig;
  language: AppLanguage;
  appTheme?: AppTheme;
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
}

export async function openTauriAlertHudWindow(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('open_alert_hud');
    return true;
  } catch {
    return false;
  }
}

export async function setTauriHudAlwaysOnTop(alwaysOnTop: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_hud_always_on_top', { alwaysOnTop });
    return true;
  } catch {
    return false;
  }
}

export async function showTauriOverlayToast(
  payload: OverlayToastPayload
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('show_overlay_toast', { payload });
    return true;
  } catch {
    return false;
  }
}

export async function hideTauriOverlayToast(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('hide_overlay_toast');
    return true;
  } catch {
    return false;
  }
}

export async function syncTauriWindowBackground(colorHex: string): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().setBackgroundColor(colorHex);
  } catch {
    // Ignore outside Tauri desktop runtime
  }
}

export async function syncTauriTrayLanguage(language: AppLanguage): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_tray_language', { language });
  } catch {
    // Ignore outside Tauri desktop runtime
  }
}

export async function keepTauriOverlayToastOnTop(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('keep_overlay_toast_on_top');
  } catch {
    // Ignore outside Tauri desktop runtime
  }
}

export interface OverlayRepositionPayload {
  config: OverlayConfig;
  language: AppLanguage;
  appTheme?: AppTheme;
}

export async function startTauriOverlayReposition(
  payload: OverlayRepositionPayload
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('start_overlay_reposition', { payload });
    return true;
  } catch {
    return false;
  }
}

export async function finishTauriOverlayReposition(
  customPosition: { x: number; y: number; width?: number; scale?: number } | null,
  hasActiveAlerts: boolean
): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('finish_overlay_reposition', {
      customPosition,
      hasActiveAlerts,
    });
  } catch {
    // Ignore outside Tauri desktop runtime
  }
}

export async function fetchTauriYouTubePage(url: string): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('youtube_fetch_page', { url });
}

export async function fetchTauriYouTubeLiveChat(
  apiKey: string,
  bodyJson: string
): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('youtube_fetch_live_chat', { apiKey, bodyJson });
}

export async function fetchTauriKickChannel(slug: string): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('kick_fetch_channel', { slug });
}

export async function startTauriKickStream(params: {
  chatroomId: string;
  channelLabel: string;
  input: string;
  clientId: string;
}): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('kick_start_stream', params);
}

export async function stopTauriKickStream(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('kick_stop_stream');
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function listenTauriKickStatus(
  handler: (status: {
    state: 'disconnected' | 'connecting' | 'connected' | 'error';
    input: string;
    channel: string;
    chatroomId: string;
    error?: string;
  }) => void
): Promise<() => void> {
  const { listen } = await import('@tauri-apps/api/event');
  return listen('notifychat://kick-status', (evt) => {
    if (evt.payload && typeof evt.payload === 'object') {
      handler(
        evt.payload as {
          state: 'disconnected' | 'connecting' | 'connected' | 'error';
          input: string;
          channel: string;
          chatroomId: string;
          error?: string;
        }
      );
    }
  });
}

export async function listenTauriKickFrame(
  handler: (rawFrame: string) => void
): Promise<() => void> {
  const { listen } = await import('@tauri-apps/api/event');
  return listen<string>('notifychat://kick-frame', (evt) => {
    if (typeof evt.payload === 'string') {
      handler(evt.payload);
    }
  });
}

export async function getTauriAutostartEnabled(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<boolean>('get_autostart_enabled');
}

export async function setTauriAutostartEnabled(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<boolean>('set_autostart_enabled', { enabled });
}

export async function openTauriExternalUrl(url: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
    return true;
  } catch {
    return false;
  }
}

export async function clearTauriOverlayToast(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('clear_overlay_toast');
    return true;
  } catch {
    return false;
  }
}

export async function getTauriObsOverlayUrl(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string>('get_obs_overlay_url');
  } catch {
    return null;
  }
}

export async function publishTauriObsAlert(alert: OverlayAlertItem): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('publish_obs_alert', { alert });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function syncTauriObsConfig(
  config: OverlayConfig,
  language: AppLanguage,
  appTheme: AppTheme
): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('update_obs_config', { config, language, appTheme });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function clearTauriObsAlerts(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('clear_obs_alerts');
  } catch {
    // Ignore outside Tauri runtime
  }
}
