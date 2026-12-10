import { useEffect } from 'react';

export type LegalTab = 'mentions' | 'privacy' | 'cgu' | 'cookies';

export interface LegalModalProps {
  open: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
  onChangeTab?: (tab: LegalTab) => void;
}

const TABS: Array<{ id: LegalTab; label: string }> = [
  { id: 'mentions', label: 'Mentions légales' },
  { id: 'privacy', label: 'Confidentialité' },
  { id: 'cgu', label: 'CGU' },
  { id: 'cookies', label: 'Cookies & stockage' },
];

const CONTACT_EMAIL = import.meta.env.VITE_LEGAL_EMAIL?.trim() || 'nzuenzuekjjosueexo@gmail.com';
const PUBLISHER_NAME = import.meta.env.VITE_LEGAL_PUBLISHER?.trim() || 'Équipe La Mappe (projet communautaire indépendant)';
const DB_PROVIDER = import.meta.env.VITE_LEGAL_DB_HOST?.trim() || 'PostgreSQL managé (Europe / Render-Supabase-Neon) et SQLite local';

export function LegalModal({
  open,
  initialTab = 'mentions',
  onClose,
  onChangeTab,
}: LegalModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-modal-title"
        className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl bg-[#151822] border border-white/12 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
          <div className="min-w-0">
            <h2 id="legal-modal-title" className="text-base sm:text-lg font-display font-bold text-slate-50 truncate">
              Informations légales — La Mappe
            </h2>
            <p className="text-[0.7rem] text-[#8D98A8] mt-0.5">
              Service gratuit sans mise d’argent ni publicité
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre légale"
            className="min-w-[38px] min-h-[38px] rounded-xl bg-[#1E212C] border border-white/10 text-slate-300 hover:text-white grid place-items-center"
          >
            ✕
          </button>
        </header>

        <div className="px-5 pt-3 pb-2 border-b border-white/8 flex flex-wrap gap-1.5" role="tablist">
          {TABS.map((t) => {
            const active = initialTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeTab?.(t.id)}
                className={[
                  'px-3 py-1.5 rounded-lg text-xs font-semibold transition',
                  active
                    ? 'bg-[#00D4FF]/15 border border-[#00D4FF]/50 text-[#00D4FF]'
                    : 'bg-[#1E212C] border border-white/8 text-[#B4BECB] hover:text-white',
                ].join(' ')}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 text-xs sm:text-[0.82rem] text-[#C8D1DD] leading-relaxed space-y-4">
          {initialTab === 'mentions' && (
            <section className="space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-50">
                Mentions légales
              </h3>
              <p>
                <strong>Éditeur du service :</strong> {PUBLISHER_NAME}. Contact :{' '}
                <a href={`mailto:${CONTACT_EMAIL}`} className="font-mono text-[#00D4FF] hover:underline">
                  {CONTACT_EMAIL}
                </a>
                .
              </p>
              <p>
                <strong>Hébergement applicatif :</strong> Render Services Inc. (525 Brannan Street,
                San Francisco, CA 94107, États-Unis — render.com).
              </p>
              <p>
                <strong>Stockage des données :</strong> {DB_PROVIDER}.
              </p>
              <p>
                <strong>Propriété intellectuelle :</strong> Les règles visuelles, interfaces, cartes
                illustrées et textes de La Mappe sont réservés à l’utilisation personnelle dans le
                cadre du service. Toute extraction automatisée sans autorisation est interdite.
              </p>
            </section>
          )}

          {initialTab === 'privacy' && (
            <section className="space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-50">
                Politique de confidentialité &amp; RGPD
              </h3>
              <p>
                La Mappe applique le principe de minimisation des données : vous pouvez jouer dès
                l’ouverture en invité, ou associer un compte e-mail / Google pour sauvegarder votre
                progression sur plusieurs appareils.
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Données enregistrées :</strong> identifiant technique aléatoire (UUID),
                  jeton de session, pseudo affiché, photo de profil optionnelle, statistiques de jeu
                  (parties, victoires, séries, quêtes du jour, trophées, XP, ELO), historique des
                  matchs, liste d’amis et cosmétiques équipés.
                </li>
                <li>
                  <strong>Finalité :</strong> permettre la reconnexion à une partie en cours, le
                  classement, les tournois, les invitations entre amis et la sauvegarde de votre
                  progression.
                </li>
                <li>
                  <strong>Durée de conservation :</strong> tant que votre compte reste actif, ou
                  jusqu’à votre demande de suppression.
                </li>
                <li>
                  <strong>Vos droits (accès, rectification, effacement) :</strong> vous pouvez
                  supprimer intégralement votre compte et vos données à tout moment depuis{' '}
                  <strong>Mon profil → Supprimer mon compte et mes données</strong>, ou en écrivant à{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className="font-mono text-[#00D4FF] hover:underline">
                    {CONTACT_EMAIL}
                  </a>
                  .
                </li>
                <li>
                  <strong>Sous-traitants &amp; transferts :</strong> l’application n’intègre aucune
                  régie publicitaire. Les données transitent uniquement vers l’hébergeur applicatif
                  et les services d’authentification/stockage configurés.
                </li>
              </ul>
            </section>
          )}

          {initialTab === 'cgu' && (
            <section className="space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-50">
                Conditions générales d’utilisation
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Accès au service :</strong> La Mappe est un jeu de cartes gratuit sans mise
                  d’argent réel ni achat intégré.
                </li>
                <li>
                  <strong>Règles de comportement :</strong> choisissez un pseudo et une photo
                  respectueux. Tout contenu injurieux, usurpation d’identité, triche, automatisation
                  ou signalement avéré entraîne la suspension ou la suppression du compte.
                </li>
                <li>
                  <strong>Arbitrage serveur :</strong> le serveur fait seul foi sur la distribution
                  des cartes, la validité des coups, les délais et les classements.
                </li>
                <li>
                  <strong>Disponibilité :</strong> le service est fourni en l’état ; des
                  interruptions de maintenance peuvent survenir.
                </li>
              </ul>
            </section>
          )}

          {initialTab === 'cookies' && (
            <section className="space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-50">
                Cookies &amp; stockage local
              </h3>
              <p>
                <strong>Zéro traceur publicitaire :</strong> La Mappe ne dépose aucun cookie
                publicitaire et n’affiche aucune annonce.
              </p>
              <p>
                <strong>Stockage technique strictement nécessaire :</strong>
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <code className="font-mono text-slate-100">lamappe_session</code> (cookie
                  HttpOnly sécurisé), <code className="font-mono text-slate-100">lamappe_device_token</code> &amp;{' '}
                  <code className="font-mono text-slate-100">lamappe_user_id</code> : conservent
                  votre session entre deux rechargements.
                </li>
                <li>
                  <code className="font-mono text-slate-100">lamappe_prefs_v1</code> : mémorise vos
                  réglages (vitesse, musique, volume sonore, mode daltonien, vibrations).
                </li>
              </ul>
              <p>
                Ces traceurs strictement nécessaires au fonctionnement du jeu ne requièrent pas de
                bandeau publicitaire. Vous pouvez les effacer via les réglages de votre navigateur ou
                le bouton de suppression de compte.
              </p>
            </section>
          )}
        </div>

        <footer className="px-5 py-3.5 border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-primary min-h-[40px] px-5 rounded-xl text-xs"
          >
            Fermer
          </button>
        </footer>
      </div>
    </div>
  );
}
