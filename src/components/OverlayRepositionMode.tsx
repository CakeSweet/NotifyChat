import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, GripHorizontal, Move, X } from 'lucide-react';
import {
  computePositionFromDrag,
  nudgeCustomPosition,
  resolveEffectiveOverlayPosition,
  type AppLanguage,
  type CustomOverlayPosition,
  type OverlayConfig,
} from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';

interface OverlayRepositionModeProps {
  config: OverlayConfig;
  language: AppLanguage;
  onConfirm: (position: CustomOverlayPosition) => void;
  onCancel: () => void;
}

function getPreviewThemeClasses(theme: OverlayConfig['theme'], isDragging: boolean): string {
  const ring = isDragging
    ? 'ring-2 ring-[var(--app-accent)] shadow-2xl scale-[1.02]'
    : 'ring-1 ring-[var(--app-accent-border)] shadow-2xl';
  if (theme === 'high-contrast') {
    return `bg-neutral-950/95 text-white border border-[var(--app-accent)] ${ring}`;
  }
  if (theme === 'frosted-glass') {
    return `bg-[var(--app-glass-bg)] backdrop-blur-md text-slate-50 border border-[var(--app-glass-border)] ${ring}`;
  }
  return `bg-[var(--app-surface)]/95 backdrop-blur-sm text-slate-50 border border-[var(--app-accent-border)] ${ring}`;
}

export function OverlayRepositionMode({
  config,
  language,
  onConfirm,
  onCancel,
}: OverlayRepositionModeProps) {
  const tr = getTranslations(language);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number } | null>(null);

  const [pos, setPos] = useState<CustomOverlayPosition>(() =>
    resolveEffectiveOverlayPosition(config)
  );
  const [isDragging, setIsDragging] = useState(false);

  const posRef = useRef(pos);
  useEffect(() => {
    posRef.current = pos;
  }, [pos]);

  const handleConfirm = useCallback(() => {
    onConfirm(posRef.current);
  }, [onConfirm]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        handleConfirm();
        return;
      }
      const step = event.shiftKey ? 10 : 2;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setPos((prev) => nudgeCustomPosition(prev, -step, 0));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setPos((prev) => nudgeCustomPosition(prev, step, 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setPos((prev) => nudgeCustomPosition(prev, 0, -step));
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setPos((prev) => nudgeCustomPosition(prev, 0, step));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleConfirm, onCancel]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const card = cardRef.current;
    if (!card) return;

    const cardRect = card.getBoundingClientRect();
    dragOffsetRef.current = {
      x: event.clientX - cardRect.left,
      y: event.clientY - cardRect.top,
    };
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const offset = dragOffsetRef.current;
    const stage = stageRef.current;
    const card = cardRef.current;
    if (!offset || !stage || !card) return;

    const stageRect = stage.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const nextPos = computePositionFromDrag(
      event.clientX,
      event.clientY,
      offset.x,
      offset.y,
      stageRect,
      { width: cardRect.width, height: cardRect.height }
    );
    setPos(nextPos);
  };

  const stopDragging = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragOffsetRef.current) {
      dragOffsetRef.current = null;
      setIsDragging(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const nearCenterX = Math.abs(pos.x - 50) <= 2;
  const nearCenterY = Math.abs(pos.y - 50) <= 2;

  return (
    <div
      data-testid="reposition-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={tr.overlayStudio.repositionTitle}
      className="fixed inset-0 z-[100] select-none overflow-hidden bg-slate-950/55 backdrop-blur-[2px]"
      style={{
        backgroundImage:
          'radial-gradient(rgba(255, 255, 255, 0.14) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
    >
      {/* Subtle safe-zone frame & center snap guides */}
      <div className="pointer-events-none fixed inset-4 sm:inset-6 rounded-2xl border border-dashed border-white/20">
        <div
          className={`absolute inset-y-0 left-1/2 -translate-x-1/2 border-l border-dashed transition-opacity duration-150 ${
            isDragging
              ? nearCenterX
                ? 'border-[var(--app-accent)] opacity-85'
                : 'border-white/25 opacity-60'
              : 'opacity-0'
          }`}
        />
        <div
          className={`absolute inset-x-0 top-1/2 -translate-y-1/2 border-t border-dashed transition-opacity duration-150 ${
            isDragging
              ? nearCenterY
                ? 'border-[var(--app-accent)] opacity-85'
                : 'border-white/25 opacity-60'
              : 'opacity-0'
          }`}
        />
        {/* Crisp corner brackets */}
        <span className="absolute -top-px -left-px h-4 w-4 rounded-tl-2xl border-t-2 border-l-2 border-[var(--app-accent)]/70" />
        <span className="absolute -top-px -right-px h-4 w-4 rounded-tr-2xl border-t-2 border-r-2 border-[var(--app-accent)]/70" />
        <span className="absolute -bottom-px -left-px h-4 w-4 rounded-bl-2xl border-b-2 border-l-2 border-[var(--app-accent)]/70" />
        <span className="absolute -bottom-px -right-px h-4 w-4 rounded-br-2xl border-b-2 border-r-2 border-[var(--app-accent)]/70" />
      </div>

      {/* Draggable stage matching real alert safe padding */}
      <div ref={stageRef} className="fixed inset-4 sm:inset-6">
        <div
          ref={cardRef}
          data-testid="reposition-draggable-card"
          data-pos-x={pos.x}
          data-pos-y={pos.y}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDragging}
          onPointerCancel={stopDragging}
          style={{
            left: `${pos.x}%`,
            top: `${pos.y}%`,
            transform: `translate(-${pos.x}%, -${pos.y}%)`,
            touchAction: 'none',
          }}
          className={`absolute w-full max-w-[360px] sm:max-w-[390px] ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div
            className={`animate-overlay-enter rounded-2xl px-4 py-3.5 transition-[box-shadow,transform,border-color] duration-150 ${getPreviewThemeClasses(
              config.theme,
              isDragging
            )}`}
          >
            {/* Header with drag grip, title, live coordinates, and confirm/cancel buttons */}
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--app-accent-soft)] text-[var(--app-accent-text)] border border-[var(--app-accent-border)]/60">
                  <Move className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-display text-sm font-semibold tracking-tight text-slate-50">
                      {tr.overlayStudio.repositionSampleAuthor}
                    </span>
                    <GripHorizontal
                      className="h-3.5 w-3.5 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                  </div>
                  <span className="block font-mono text-[10px] leading-tight text-[var(--app-accent-text)] tabular-nums">
                    X {Math.round(pos.x)}% · Y {Math.round(pos.y)}%
                  </span>
                </div>
              </div>

              <div
                className="flex items-center gap-1.5 shrink-0"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  data-testid="reposition-confirm-btn"
                  onClick={handleConfirm}
                  aria-label={tr.overlayStudio.repositionConfirm}
                  title={tr.overlayStudio.repositionConfirm}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-slate-950 shadow-md shadow-emerald-950/40 transition-all hover:scale-105 hover:bg-emerald-400 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <Check className="h-4 w-4" strokeWidth={2.75} />
                </button>
                <button
                  type="button"
                  data-testid="reposition-cancel-btn"
                  onClick={onCancel}
                  aria-label={tr.overlayStudio.repositionCancel}
                  title={tr.overlayStudio.repositionCancel}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-slate-800/90 text-slate-200 shadow-md transition-all hover:scale-105 hover:border-rose-400/70 hover:bg-rose-500 hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                >
                  <X className="h-4 w-4" strokeWidth={2.5} />
                </button>
              </div>
            </div>

            {/* Instruction copy */}
            <p className="mt-2.5 text-sm leading-snug text-slate-100">
              {tr.overlayStudio.repositionHint}
            </p>

            {/* Subtle keyboard hint */}
            <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2 text-[11px] text-slate-400">
              <span>{tr.overlayStudio.repositionKeysHint}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
