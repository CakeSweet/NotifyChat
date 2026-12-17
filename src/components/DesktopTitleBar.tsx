import { useEffect, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';
import type { AppLanguage } from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';
import { isTauriRuntime } from '../utils/tauriBridge';

interface DesktopTitleBarProps {
  title: string;
  language: AppLanguage;
}

let windowModulePromise: Promise<typeof import('@tauri-apps/api/window')> | null = null;

function getTauriWindowModule() {
  if (!windowModulePromise) {
    windowModulePromise = import('@tauri-apps/api/window');
  }
  return windowModulePromise;
}

export function DesktopTitleBar({ title, language }: DesktopTitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);
  const tr = getTranslations(language);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | undefined;

    void (async () => {
      try {
        const { getCurrentWindow } = await getTauriWindowModule();
        const appWindow = getCurrentWindow();
        const maximized = await appWindow.isMaximized();
        if (!active) return;
        setIsMaximized(maximized);

        const cleanup = await appWindow.onResized(async () => {
          try {
            const nextMaximized = await appWindow.isMaximized();
            if (active) setIsMaximized(nextMaximized);
          } catch {
            // Ignore resize query errors outside Tauri window context
          }
        });
        if (!active) {
          cleanup();
        } else {
          unlisten = cleanup;
        }
      } catch {
        // Ignore when running in browser preview with mocked internals
      }
    })();

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const handleMinimize = async () => {
    try {
      const { getCurrentWindow } = await getTauriWindowModule();
      await getCurrentWindow().minimize();
    } catch {
      // Ignore outside Tauri runtime
    }
  };

  const handleToggleMaximize = async () => {
    try {
      const { getCurrentWindow } = await getTauriWindowModule();
      const appWindow = getCurrentWindow();
      await appWindow.toggleMaximize();
      setIsMaximized(await appWindow.isMaximized());
    } catch {
      // Ignore outside Tauri runtime
    }
  };

  const handleClose = async () => {
    try {
      const { getCurrentWindow } = await getTauriWindowModule();
      await getCurrentWindow().close();
    } catch {
      // Ignore outside Tauri runtime
    }
  };

  return (
    <div
      data-testid="desktop-titlebar"
      data-tauri-drag-region
      onDoubleClick={() => void handleToggleMaximize()}
      className="sticky top-0 z-50 flex h-9 w-full shrink-0 select-none items-center justify-between border-b border-[var(--app-border)] bg-[var(--app-inset)] pl-3.5 text-xs text-slate-300"
    >
      <div
        data-tauri-drag-region
        className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-3"
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full bg-[var(--app-accent)]"
        />
        <span
          data-tauri-drag-region
          className="truncate font-display text-xs font-semibold tracking-tight text-slate-200"
        >
          {title}
        </span>
      </div>

      <div className="flex h-full shrink-0 items-stretch">
        <button
          type="button"
          onClick={() => void handleMinimize()}
          aria-label={tr.windowControls.minimize}
          title={tr.windowControls.minimize}
          className="flex h-full w-10 items-center justify-center text-slate-400 transition-colors hover:bg-[var(--app-accent-soft)] hover:text-[var(--app-accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--app-accent)]"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void handleToggleMaximize()}
          aria-label={
            isMaximized ? tr.windowControls.restore : tr.windowControls.maximize
          }
          title={
            isMaximized ? tr.windowControls.restore : tr.windowControls.maximize
          }
          className="flex h-full w-10 items-center justify-center text-slate-400 transition-colors hover:bg-[var(--app-accent-soft)] hover:text-[var(--app-accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--app-accent)]"
        >
          {isMaximized ? (
            <Copy className="h-3 w-3" />
          ) : (
            <Square className="h-3 w-3" />
          )}
        </button>
        <button
          type="button"
          onClick={() => void handleClose()}
          aria-label={tr.windowControls.close}
          title={tr.windowControls.close}
          className="flex h-full w-10 items-center justify-center text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-400"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
