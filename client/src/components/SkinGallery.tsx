import { useState } from 'react';
import type { CosmeticEntryView } from '../types';
import { resolveSkin, skinProps } from '../utils/skins';

/* ==========================================================================
   Galerie de skins — habillage complet (plateau + dos et face des cartes).

   L'aperçu de chaque vignette utilise EXACTEMENT les mêmes variables CSS que la
   table réelle (`skinProps`), donc il ne peut pas mentir sur ce que le joueur
   obtiendra : c'est le même mécanisme d'héritage, à une autre échelle.

   Le déblocage est décidé par le SERVEUR (`unlocked`) : cette vue n'invente
   aucun seuil, elle affiche ce qu'on lui donne.
   ========================================================================== */

export interface SkinGalleryProps {
  /** Catalogue serveur : id, libellé, niveau requis, débloqué, équipé. */
  entries: CosmeticEntryView[];
  selectedId: string;
  /** Niveau du joueur, pour expliquer un verrou. */
  level: number;
  onSelect: (id: string) => Promise<boolean>;
}

export function SkinGallery({ entries, selectedId, level, onSelect }: SkinGalleryProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (entries.length === 0) return null;

  // Le bandeau ne s'affiche que si un skin PROPOSÉ tourne encore sur des
  // placeholders. Livrer les vrais fichiers le fait disparaître tout seul.
  const hasPlaceholders = entries.some((e) => resolveSkin(e.id).placeholder);

  const handleSelect = async (entry: CosmeticEntryView) => {
    if (!entry.unlocked || busyId !== null || entry.id === selectedId) return;
    setBusyId(entry.id);
    await onSelect(entry.id);
    setBusyId(null);
  };

  return (
    <section className="mt-6">
      <h2 className="text-xs font-medium uppercase tracking-wider text-white/45 mb-3">
        Apparence
      </h2>

      {hasPlaceholders && (
        <p className="skin-placeholder-note" role="note">
          <span aria-hidden>⚠</span>
          <span>
            Visuels provisoires : les skins utilisent des images de calage. Les fichiers
            définitifs se substituent sans changer le fonctionnement.
          </span>
        </p>
      )}

      <div className="skin-gallery">
        {entries.map((entry) => {
          const def = resolveSkin(entry.id);
          const isSelected = entry.id === selectedId;
          const locked = !entry.unlocked;
          return (
            <button
              key={entry.id}
              type="button"
              className="skin-card"
              // `aria-disabled` plutôt que `disabled` : la vignette reste
              // focalisable au clavier, donc son verrou reste lisible par un
              // lecteur d'écran au lieu d'être sauté silencieusement.
              aria-disabled={locked || undefined}
              aria-pressed={isSelected}
              onClick={() => void handleSelect(entry)}
              {...skinProps(entry.id)}
            >
              {def.placeholder && <span className="skin-card__badge">provisoire</span>}

              <span className="skin-preview" data-empty={def.ext ? undefined : 'true'} aria-hidden />

              <span className="skin-card__label">{entry.label}</span>
              <span className="skin-card__hint">{entry.hint}</span>

              {locked ? (
                <span className="skin-card__lock">
                  🔒 Niveau {entry.requiredLevel} (vous : {level})
                </span>
              ) : (
                <span className="skin-card__lock">
                  {busyId === entry.id ? '…' : isSelected ? '✓ Équipé' : 'Équiper'}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
