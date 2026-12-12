import type { ReactNode } from 'react';
import { SUIT_COLORS_ON_DARK } from '../utils/cards';
import { SuitIcon } from './Icons';
import { SidePanel } from './SidePanel';

export interface RulesPanelProps {
  open: boolean;
  onClose: () => void;
  onStartTutorial?: () => void;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6 last:mb-1">
      <h3 className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-[#00D4FF] mb-2">
        {title}
      </h3>
      <div className="text-sm text-[#B4BECB] leading-relaxed space-y-2.5">{children}</div>
    </section>
  );
}

function WinCard({
  index,
  title,
  accent,
  children,
}: {
  index: number;
  title: string;
  accent: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl bg-[#1E212C] border border-white/8 p-3.5">
      <p className="flex items-baseline gap-2 mb-1">
        <span
          className="font-mono font-bold text-sm leading-none tabular-nums"
          style={{ color: accent }}
        >
          {index}.
        </span>
        <strong className="font-display text-sm font-bold" style={{ color: accent }}>
          {title}
        </strong>
      </p>
      <p className="text-xs sm:text-sm text-[#B4BECB] leading-relaxed">{children}</p>
    </div>
  );
}

export function RulesPanel({ open, onClose, onStartTutorial }: RulesPanelProps) {
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title="Les règles"
      subtitle="Tout tient en une page"
    >
      <p className="mb-5 text-base font-medium leading-snug text-slate-100">
        Un pli, une couleur demandée, la plus forte l’emporte. Celui qui remporte le dernier pli
        remporte la partie — sauf si quelqu’un a gagné avant.
      </p>

      {onStartTutorial && (
        <div className="mb-6 rounded-xl bg-[#121B28] border border-[#00D4FF]/30 p-3.5 flex flex-col gap-2.5">
          <p className="text-xs text-[#C8D1DD] leading-relaxed">
            Pas envie de tout lire ? Apprenez directement sur la table avec un match guidé en 1 minute.
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartTutorial();
            }}
            className="btn-primary w-full min-h-[40px] rounded-xl text-xs"
          >
            Lancer le match tutoriel →
          </button>
        </div>
      )}

      <Section title="Le paquet">
        <p>
          <strong className="text-slate-100">28 cartes</strong> : quatre couleurs —{' '}
          <span className="inline-flex items-center gap-1 font-medium text-slate-100 whitespace-nowrap">
            <span style={{ color: SUIT_COLORS_ON_DARK.heart }}>
              <SuitIcon suit="heart" />
            </span>
            Cœur
          </span>
          ,{' '}
          <span className="inline-flex items-center gap-1 font-medium text-slate-100 whitespace-nowrap">
            <span style={{ color: SUIT_COLORS_ON_DARK.diamond }}>
              <SuitIcon suit="diamond" />
            </span>
            Carreau
          </span>
          ,{' '}
          <span className="inline-flex items-center gap-1 font-medium text-slate-100 whitespace-nowrap">
            <span style={{ color: SUIT_COLORS_ON_DARK.club }}>
              <SuitIcon suit="club" />
            </span>
            Trèfle
          </span>
          ,{' '}
          <span className="inline-flex items-center gap-1 font-medium text-slate-100 whitespace-nowrap">
            <span style={{ color: SUIT_COLORS_ON_DARK.spade }}>
              <SuitIcon suit="spade" />
            </span>
            Pique
          </span>{' '}
          — et sept rangs, du <strong className="text-slate-100">3 au 9</strong>. Ni figure, ni as,
          ni atout.
        </p>
        <p>
          De <strong className="text-slate-100">2 à 4 joueurs</strong>. Chacun reçoit{' '}
          <strong className="text-slate-100">5 cartes</strong>. Le reste du paquet dort : il ne
          rentrera pas en jeu.
        </p>
      </Section>

      <Section title="Les trois façons de gagner">
        <WinCard index={1} title="Tout déposer" accent="#4ade80">
          Avant de mener, avec vos 5 cartes encore en main, vous restez libre de jouer normalement
          ou d’appuyer sur <strong className="text-slate-100">« Tout déposer »</strong>. Si la somme
          est <strong className="text-slate-100">inférieure ou égale à 21</strong>, la partie est à
          vous, immédiatement. Si elle dépasse 21,{' '}
          <strong className="text-slate-100">vous êtes éliminé</strong>. À vous de le repérer et de
          choisir.
        </WinCard>
        <WinCard index={2} title="Triple 7" accent="#f59e0b">
          Si vous détenez trois 7 en main, à vous de les repérer et d’appuyer sur{' '}
          <strong className="text-slate-100">« Annoncer Triple 7 »</strong> avant de les jouer :
          rien n’est automatique. Si vous jouez une carte sans annoncer votre Triple 7, la partie
          continue normalement.
        </WinCard>
        <WinCard index={3} title="Dernier pli" accent="#00d4ff">
          La fin normale. Quand toutes les mains sont vides, celui qui a remporté le dernier pli
          remporte la partie.
        </WinCard>
      </Section>

      <Section title="Le déroulement d'un pli">
        <p>
          Le <strong className="text-white/90">meneur</strong> pose une carte de son choix : sa
          couleur devient la <strong className="text-white/90">couleur demandée</strong> du pli.
        </p>
        <p>
          Les autres doivent <strong className="text-white/90">suivre cette couleur</strong> s'ils
          en possèdent au moins une — vous n'êtes jamais obligé de monter : si vous avez plusieurs
          cartes de cette couleur (par exemple un 4 et un 9), vous êtes libre de jouer la plus
          petite pour garder la plus forte. Sinon, ils posent n'importe quelle carte : on dit qu'ils{' '}
          <strong className="text-white/90">« dorment »</strong>. Une carte qui dort ne peut pas
          remporter le pli, même si c'est un 9.
        </p>
        <p>
          La <strong className="text-white/90">plus haute carte de la couleur demandée</strong>{' '}
          remporte le pli. Son propriétaire mène le pli suivant.
        </p>
        <p>
          Les cartes jouées rejoignent la <strong className="text-white/90">Banque</strong> et ne
          reviennent plus jamais en jeu.
        </p>
      </Section>

      <Section title="Les coups spéciaux">
        <p>
          Un <strong className="text-white/90">3</strong> est la carte la plus faible du jeu. La
          mener et remporter quand même le pli signifie que{' '}
          <strong className="text-white/90">personne n'a pu suivre la couleur</strong>. C'est le
          coup d'éclat de La Mappe.
        </p>
        <p>
          Ces coups ne comptent que sur les <strong className="text-white/90">derniers plis</strong>,
          et la série doit se terminer sur le tout dernier — celui qui décide de la partie. Les
          trophées gagnés et perdus s'ajoutent au barème habituel.
        </p>
        <ul className="space-y-2">
          <li className="rounded-xl bg-white/[0.04] border border-cyan-400/25 p-2.5">
            <strong className="font-display text-cyan-200">KORA</strong>
            <span className="text-white/50"> · 1 pénalité</span>
            <br />
            Un 3 imbattu au 5<sup>e</sup> tour.{' '}
            <strong className="text-lime-300">+5</strong> pour l'auteur,{' '}
            <strong className="text-rose-300">−5</strong> pour la cible.
          </li>
          <li className="rounded-xl bg-white/[0.04] border border-amber-400/25 p-2.5">
            <strong className="font-display text-amber-200">RAFALE</strong>
            <span className="text-white/50"> · 2 pénalités</span>
            <br />
            Deux 3 imbattus d'affilée, aux 4<sup>e</sup> et 5<sup>e</sup> tours.{' '}
            <strong className="text-lime-300">+12</strong> pour l'auteur,{' '}
            <strong className="text-rose-300">−10</strong> pour la cible.
          </li>
          <li className="rounded-xl bg-white/[0.04] border border-rose-400/25 p-2.5">
            <strong className="font-display text-rose-200">CARNAGE</strong>
            <span className="text-white/50"> · 3 pénalités</span>
            <br />
            Trois 3 imbattus d'affilée, aux 3<sup>e</sup>, 4<sup>e</sup> et 5<sup>e</sup> tours.{' '}
            <strong className="text-lime-300">+25</strong> pour l'auteur,{' '}
            <strong className="text-rose-300">−20</strong> pour la cible.
          </li>
        </ul>
        <p className="text-white/50">
          Une partie écourtée par un « Tout déposer » ou un Triple 7 n'accorde aucun coup spécial :
          la série n'a pas eu le temps d'aller au bout.
        </p>
      </Section>

      <Section title="Trophées et rangs">
        <p>
          Une victoire rapporte <strong className="text-white/90">+10 trophées</strong>. Une défaite
          en coûte selon votre rang — et <strong className="text-white/90">rien du tout</strong> au
          rang Bois, le temps d'apprendre.
        </p>
        <p>
          Bois (0–249) ne perd rien · Bronze (250–499) −2 · Argent (500–749) −4 · Or (750–999) −6 ·
          Prestige (1000+) de −8 à −10.
        </p>
        <p className="text-white/50">
          Votre total ne descend jamais sous zéro, même après un Carnage encaissé.
        </p>
      </Section>

      <Section title="Le chrono">
        <p>
          Dès que le meneur a posé, un chrono de{' '}
          <strong className="text-white/90">40 secondes</strong> démarre pour tous ceux qui doivent
          répondre.
        </p>
        <p>
          S'il expire, le serveur joue pour vous la{' '}
          <strong className="text-white/90">carte valide la plus faible</strong> de votre main. La
          partie ne s'arrête jamais, personne n'attend.
        </p>
        <p>Le pli se résout dès que tout le monde a répondu, sans attendre la fin du chrono.</p>
      </Section>

      <Section title="Si la connexion lâche">
        <p>
          La partie <strong className="text-white/90">ne s'arrête pas</strong>. Vous disposez de{' '}
          <strong className="text-white/90">40 secondes</strong> pour revenir : votre main, votre
          place et le tour en cours vous attendent, et le serveur joue votre carte la plus faible
          si votre tour arrive entre-temps.
        </p>
        <p>
          Revenez simplement sur le jeu — la reconnexion est automatique. Depuis l'accueil, le
          bouton <strong className="text-white/90">« Rejoindre ma partie »</strong> vous y ramène.
        </p>
        <p className="text-white/50">
          Passé ce délai, la partie est perdue par forfait, avec la perte de trophées d'une défaite
          ordinaire.
        </p>
      </Section>

      <Section title="À la table">
        <ul className="list-disc pl-4 space-y-1.5 text-white/60 marker:text-white/25">
          <li>La couleur demandée est toujours rappelée au centre de la table.</li>
          <li>Une carte grisée dans votre main est injouable pour ce pli.</li>
          <li>Glissez une carte vers le centre pour la jouer, ou touchez-la deux fois.</li>
          <li>Le compteur « Banque » indique le nombre de cartes déjà sorties du jeu.</li>
          <li>Le journal des plis rejoue toute la partie, carte par carte.</li>
        </ul>
      </Section>
    </SidePanel>
  );
}
