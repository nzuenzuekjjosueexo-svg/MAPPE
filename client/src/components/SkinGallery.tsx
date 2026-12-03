import { useState } from 'react';
import type { CosmeticEntryView } from '../types';
import { resolveSkin, skinProps } from '../utils/skins';
import { IconLock } from './Icons';

export interface SkinGalleryProps {
  entries: CosmeticEntryView[];
  selectedId: string;
  level: number;
  onSelect: (id: string) => Promise<boolean>;
}

export function SkinGallery({ entries, selectedId, level, onSelect }: SkinGalleryProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const visibleEntries = entries.filter((e) => !resolveSkin(e.id).placeholder);
  if (visibleEntries.length === 0) return null;

  const handleSelect = async (entry: CosmeticEntryView) => {
    if (!entry.unlocked || busyId !== null || entry.id === selectedId) return;
    setBusyId(entry.id);
    await onSelect(entry.id);
    setBusyId(null);
  };

  return (
    <section className="mt-1">
      <div className="skin-gallery">
        {visibleEntries.map((entry) => {
          const def = resolveSkin(entry.id);
          const isSelected = entry.id === selectedId;
          const locked = !entry.unlocked;
          return (
            <button
              key={entry.id}
              type="button"
              className="skin-card"
              aria-disabled={locked || undefined}
              aria-pressed={isSelected}
              onClick={() => void handleSelect(entry)}
              {...skinProps(entry.id)}
            >
              <span className="skin-preview" data-empty={def.ext ? undefined : 'true'} aria-hidden />

              <span className="skin-card__label">{entry.label}</span>
              <span className="skin-card__hint">{entry.hint}</span>

              {locked ? (
                <span className="skin-card__lock inline-flex items-center gap-1">
                  <IconLock className="w-3 h-3 shrink-0" />
                  <span>
                    Niv. {entry.requiredLevel} (vous : {level})
                  </span>
                </span>
              ) : (
                <span className="skin-card__lock text-[#00D4FF]">
                  {busyId === entry.id ? '…' : isSelected ? 'Équipé' : 'Équiper'}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
