import { useRef, useState, type ChangeEvent } from 'react';
import { Play, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import {
  SOUND_PRESETS,
  type AlertSettings,
  type CustomSound,
} from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';

interface SoundAlertPanelProps {
  settings: AlertSettings;
  audioUnlocked: boolean;
  onEnableAudio: () => Promise<boolean>;
  onPreviewSound: (soundId: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<AlertSettings>) => Promise<void>;
}

export function SoundAlertPanel({
  settings,
  audioUnlocked,
  onEnableAudio,
  onPreviewSound,
  onUpdateSettings,
}: SoundAlertPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const tr = getTranslations(settings.language);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('audio/')) {
      setUploadError(tr.soundStudio.invalidAudioType);
      e.target.value = '';
      return;
    }

    if (file.size > 1_500_000) {
      setUploadError(tr.soundStudio.fileTooLarge);
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl.startsWith('data:audio/')) {
        setUploadError(tr.soundStudio.readAudioError);
        return;
      }
      const cleanName = file.name.replace(/\.[^/.]+$/, '').slice(0, 40) || 'Custom Alert';
      const newSound: CustomSound = {
        id: `custom-${Date.now()}`,
        name: cleanName,
        dataUrl,
        sizeBytes: file.size,
        createdAt: Date.now(),
      };
      const updatedList = [...settings.customSounds, newSound].slice(-6);
      void onUpdateSettings({
        customSounds: updatedList,
        selectedSoundId: newSound.id,
      });
      void onPreviewSound(newSound.id);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDeleteCustomSound = (soundId: string) => {
    const nextSounds = settings.customSounds.filter((s) => s.id !== soundId);
    const patch: Partial<AlertSettings> = { customSounds: nextSounds };
    if (settings.selectedSoundId === soundId) {
      patch.selectedSoundId = 'studio-chime';
    }
    if (settings.prioritySoundId === soundId) {
      patch.prioritySoundId = 'crystal-bell';
    }
    void onUpdateSettings(patch);
  };

  const volumePercent = Math.round(settings.masterVolume * 100);

  return (
    <section
      aria-labelledby="sound-studio-heading"
      className="app-card rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 space-y-5"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="sound-studio-heading" className="font-display text-base font-semibold text-slate-50">
            {tr.soundStudio.heading}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {tr.soundStudio.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
          aria-pressed={settings.soundEnabled}
          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
            settings.soundEnabled
              ? 'border-[var(--app-border-strong)] bg-[var(--app-inset)] text-slate-100 hover:border-slate-500'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
          }`}
        >
          {settings.soundEnabled ? (
            <>
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>{tr.soundStudio.soundActive}</span>
            </>
          ) : (
            <>
              <VolumeX className="h-3.5 w-3.5" />
              <span>{tr.soundStudio.muted}</span>
            </>
          )}
        </button>
      </div>

      {!audioUnlocked && settings.soundEnabled && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] px-3.5 py-2.5">
          <p className="text-xs text-[var(--app-accent-text)]">
            {tr.soundStudio.audioWaitingHint}
          </p>
          <button
            type="button"
            onClick={() => void onEnableAudio()}
            className="rounded-md bg-[var(--app-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--app-accent-fg)] hover:bg-[var(--app-accent-hover)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent-hover)]"
          >
            {tr.soundStudio.enableAudio}
          </button>
        </div>
      )}

      {/* Volume & Routing */}
      <div className="space-y-4">
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="master-volume-slider" className="font-medium text-slate-300">
              {tr.soundStudio.masterVolume}
            </label>
            <span className="font-mono text-slate-300 tabular-nums">{volumePercent}%</span>
          </div>
          <input
            id="master-volume-slider"
            type="range"
            min={0}
            max={100}
            value={volumePercent}
            onChange={(e) =>
              void onUpdateSettings({ masterVolume: Number(e.target.value) / 100 })
            }
            className="w-full accent-[var(--app-accent)] cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="standard-sound-select" className="block text-xs font-medium text-slate-400 mb-1">
              {tr.soundStudio.standardSound}
            </label>
            <select
              id="standard-sound-select"
              value={settings.selectedSoundId}
              onChange={(e) => void onUpdateSettings({ selectedSoundId: e.target.value })}
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 text-sm text-slate-100 focus:border-[var(--app-accent-border)] focus:outline-none"
            >
              <optgroup label={tr.soundStudio.studioPresetsGroup}>
                {SOUND_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </optgroup>
              {settings.customSounds.length > 0 && (
                <optgroup label={tr.soundStudio.customSoundsGroup}>
                  {settings.customSounds.map((sound) => (
                    <option key={sound.id} value={sound.id}>
                      {sound.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label htmlFor="priority-sound-select" className="block text-xs font-medium text-slate-400 mb-1">
              {tr.soundStudio.prioritySound}
            </label>
            <select
              id="priority-sound-select"
              value={settings.prioritySoundId}
              onChange={(e) => void onUpdateSettings({ prioritySoundId: e.target.value })}
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 text-sm text-slate-100 focus:border-[var(--app-accent-border)] focus:outline-none"
            >
              <optgroup label={tr.soundStudio.studioPresetsGroup}>
                {SOUND_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </optgroup>
              {settings.customSounds.length > 0 && (
                <optgroup label={tr.soundStudio.customSoundsGroup}>
                  {settings.customSounds.map((sound) => (
                    <option key={sound.id} value={sound.id}>
                      {sound.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Built-in Presets Quick Preview */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-slate-400">
          {tr.soundStudio.studioPresetsTitle}
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {SOUND_PRESETS.map((preset) => {
            const isSelected = settings.selectedSoundId === preset.id;
            return (
              <div
                key={preset.id}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                  isSelected
                    ? 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)]'
                    : 'border-[var(--app-border)] bg-[var(--app-inset)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void onUpdateSettings({ selectedSoundId: preset.id })}
                  className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] rounded"
                >
                  <div className="text-xs font-medium text-slate-100 truncate">{preset.name}</div>
                  <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {preset.durationLabel}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void onPreviewSound(preset.id)}
                  aria-label={tr.soundStudio.previewPresetAria(preset.name)}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] text-slate-300 hover:border-slate-500 hover:text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                >
                  <Play className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom Audio Upload */}
      <div className="space-y-2.5 border-t border-[var(--app-border)] pt-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="block text-xs font-medium text-slate-300">
              {tr.soundStudio.customSoundFiles}
            </span>
            <span className="text-[11px] text-slate-400">
              {tr.soundStudio.customSoundHint}
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={handleFileChange}
            className="hidden"
            id="custom-sound-upload"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-inset)] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{tr.soundStudio.uploadSound}</span>
          </button>
        </div>

        {uploadError && (
          <p role="alert" className="text-xs text-rose-400">
            {uploadError}
          </p>
        )}

        {settings.customSounds.length > 0 && (
          <div className="space-y-1.5">
            {settings.customSounds.map((sound) => {
              const isSelected = settings.selectedSoundId === sound.id;
              return (
                <div
                  key={sound.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                    isSelected
                      ? 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)]'
                      : 'border-[var(--app-border)] bg-[var(--app-inset)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void onUpdateSettings({ selectedSoundId: sound.id })}
                    className="min-w-0 flex-1 text-left text-xs font-medium text-slate-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] rounded"
                  >
                    {sound.name}
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onPreviewSound(sound.id)}
                      aria-label={tr.soundStudio.previewCustomAria(sound.name)}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-slate-300 hover:bg-[var(--app-surface)] hover:text-white"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomSound(sound.id)}
                      aria-label={tr.soundStudio.deleteCustomAria(sound.name)}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-[var(--app-surface)] hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Alert Trigger Rules */}
      <div className="space-y-3 border-t border-[var(--app-border)] pt-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="cooldown-select" className="block text-xs font-medium text-slate-400 mb-1">
              {tr.soundStudio.alertCooldown}
            </label>
            <select
              id="cooldown-select"
              value={settings.cooldownSeconds}
              onChange={(e) =>
                void onUpdateSettings({ cooldownSeconds: Number(e.target.value) })
              }
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 text-sm text-slate-100 focus:border-[var(--app-accent-border)] focus:outline-none"
            >
              <option value={0}>{tr.soundStudio.noCooldown}</option>
              {[1, 3, 5, 10].map((sec) => (
                <option key={sec} value={sec}>
                  {tr.soundStudio.cooldownSecond(sec)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="keyword-filter-input" className="block text-xs font-medium text-slate-400 mb-1">
              {tr.soundStudio.keywordFilter}
            </label>
            <input
              id="keyword-filter-input"
              type="text"
              value={settings.keywordFilter}
              onChange={(e) => void onUpdateSettings({ keywordFilter: e.target.value })}
              placeholder={tr.soundStudio.keywordPlaceholder}
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[var(--app-accent-border)] focus:outline-none"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={settings.onlyPriorityAlerts}
            onChange={(e) =>
              void onUpdateSettings({ onlyPriorityAlerts: e.target.checked })
            }
            className="h-4 w-4 rounded border-slate-700 bg-[var(--app-inset)] accent-[var(--app-accent)]"
          />
          <span className="text-xs text-slate-300">
            {tr.soundStudio.onlyPriorityLabel}
          </span>
        </label>
      </div>
    </section>
  );
}
