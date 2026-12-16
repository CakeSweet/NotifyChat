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
