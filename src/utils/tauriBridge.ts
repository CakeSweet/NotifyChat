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
