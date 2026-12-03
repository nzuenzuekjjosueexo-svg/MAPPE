// [MODIF] Fenêtre modale d'informations légales (Mentions légales, Confidentialité, CGU, Cookies/stockage) — À FAIRE VALIDER.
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
            <p className="text-[0.7rem] text-amber-300/90 mt-0.5">
              Modèle à faire valider avant ouverture commerciale au public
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
                Mentions légales (à faire valider)
              </h3>
              <p>
                <strong>Éditeur du site :</strong> [NOM ET PRÉNOM OU RAISON SOCIALE], résidant à
                [ADRESSE POSTALE COMPLÈTE]. Contact :{' '}
                <span className="font-mono text-slate-200">[EMAIL DE CONTACT]</span>.
              </p>
              <p>
                <strong>Directeur de publication :</strong> [NOM DU RESPONSABLE].
              </p>
              <p>
                <strong>Hébergement applicatif :</strong> Render Services Inc. (525 Brannan Street,
                San Francisco, CA 94107, États-Unis — render.com).
              </p>
              <p>
                <strong>Hébergement de la base de données :</strong> [NOM DU FOURNISSEUR POSTGRESQL
                EX. SUPABASE / NEON ET RÉGION CHOISIE EX. EU-WEST].
              </p>
              <p>
                <strong>Propriété intellectuelle :</strong> Les règles visuelles, interfaces, cartes
                SVG et textes de La Mappe sont protégés. Toute reproduction ou extraction automatisée
                sans autorisation est interdite.
              </p>
            </section>
          )}

          {initialTab === 'privacy' && (
            <section className="space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-50">
                Politique de confidentialité &amp; RGPD (à faire valider)
              </h3>
              <p>
                La Mappe applique le principe de minimisation des données : aucune adresse e-mail,
                aucun numéro de téléphone ni donnée bancaire n’est collecté pour jouer.
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Données enregistrées :</strong> identifiant technique aléatoire (UUID),
                  jeton d’appareil, pseudo affiché, identifiant de récupération optionnel et mot de
                  passe chiffré (hachage bcrypt), statistiques de jeu (parties, victoires, trophées,
                  XP, ELO) et cosmétiques équipés.
                </li>
                <li>
                  <strong>Finalité :</strong> permettre la reconnexion à une partie en cours, le
                  classement, les tournois et la sauvegarde de votre progression.
                </li>
                <li>
                  <strong>Durée de conservation :</strong> tant que votre compte reste actif, ou
                  jusqu’à votre demande de suppression.
                </li>
                <li>
                  <strong>Vos droits (accès, rectification, effacement) :</strong> vous pouvez
                  supprimer intégralement votre compte et vos données à tout moment depuis{' '}
                  <strong>Mon profil → Supprimer mon compte et mes données</strong>, ou en écrivant à{' '}
                  <span className="font-mono text-slate-200">[EMAIL DE CONTACT]</span>.
                </li>
                <li>
                  <strong>Sous-traitants &amp; transferts :</strong> l’application ne charge aucune
                  police ou régie publicitaire tierce. Les données transitent uniquement vers
                  l’hébergeur applicatif (Render) et la base de données PostgreSQL configurée.
                </li>
              </ul>
            </section>
          )}

          {initialTab === 'cgu' && (
            <section className="space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-50">
                Conditions générales d’utilisation (à faire valider)
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Accès au service :</strong> La Mappe est un jeu de cartes gratuit sans mise
                  d’argent réel ni achat intégré.
                </li>
                <li>
                  <strong>Règles de comportement :</strong> choisissez un pseudo respectueux. Tout
                  pseudo injurieux, usurpation d’identité, triche, automatisation ou aspiration de
                  données entraîne la suppression du compte ou le blocage d’accès.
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
                Politique cookies &amp; stockage local (à faire valider)
              </h3>
              <p>
                <strong>Zéro traceur publicitaire ou analytique :</strong> La Mappe ne dépose aucun
                cookie de suivi, aucune mesure d’audience tierce et n’affiche aucune publicité.
              </p>
              <p>
                <strong>Stockage technique strictement nécessaire (localStorage) :</strong>
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <code className="font-mono text-slate-100">lamappe_device_token</code> &amp;{' '}
                  <code className="font-mono text-slate-100">lamappe_user_id</code> : conservent
                  votre session invitée ou connectée entre deux rechargements.
                </li>
                <li>
                  <code className="font-mono text-slate-100">lamappe.prefs.v1</code> : mémorise vos
                  réglages (vitesse, volume sonore, intensité des effets, vibrations).
                </li>
              </ul>
              <p>
                Conformément aux recommandations CNIL, ces stockages strictement nécessaires au
                fonctionnement du jeu demandé par l’utilisateur ne requièrent pas de bandeau de
                consentement publicitaire. Vous pouvez les effacer via les réglages de votre
                navigateur ou le bouton de suppression de compte.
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
