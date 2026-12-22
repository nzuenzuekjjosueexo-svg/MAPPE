import { useEffect, useState, type ReactNode } from 'react';
import type { AvatarFrameId, NameStyleId, PlayerTitleId } from '../types';
import { useI18n } from '../i18n';
import {
  resolveAvatarFrameClass,
  resolveNameStyleClass,
  resolvePlayerTitleLabel,
} from '../utils/playerCosmetics';
import { IconBot } from './Icons';

export type PlayerAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'match' | 'intro';

const SIZE_CLASSES: Record<PlayerAvatarSize, string> = {
  xs: 'w-5 h-5 rounded-full text-[0.65rem] bg-[#171922] border border-white/15 font-display font-bold text-[#00D4FF]',
  sm: 'w-9 h-9 rounded-lg text-sm bg-[#11131B] border border-white/10 font-display font-bold text-slate-100',
  md: 'w-12 h-12 rounded-xl text-xl bg-[#171922] border border-[#00D4FF]/30 font-display font-bold text-[#00D4FF]',
  lg: 'w-16 h-16 rounded-2xl text-2xl bg-[#171922] border border-[#00D4FF]/30 font-display font-extrabold text-[#00D4FF]',
  match: 'seat-avatar',
  intro: 'intro-player__disc',
};

interface PlayerAvatarProps {
  name: string;
  avatarUrl?: string | null;
  avatarFrame?: AvatarFrameId | string | null;
  isBot?: boolean;
  size?: PlayerAvatarSize;
  className?: string;
  children?: ReactNode;
}

function avatarFallbackText(name: string, size: PlayerAvatarSize): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  if (size !== 'intro') return trimmed.charAt(0).toUpperCase();
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function PlayerAvatar({
  name,
  avatarUrl,
  avatarFrame,
  isBot = false,
  size = 'sm',
  className = '',
  children,
}: PlayerAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const showPhoto = Boolean(avatarUrl) && !imgFailed && !isBot;
  const frameClass = resolveAvatarFrameClass(isBot ? 'aucun' : avatarFrame);
  const baseClass = SIZE_CLASSES[size];

  return (
    <span
      className={`player-avatar relative grid place-items-center shrink-0 select-none ${baseClass} ${frameClass} ${className}`.trim()}
    >
      {showPhoto ? (
        <img
          src={avatarUrl!}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="player-avatar__img"
        />
      ) : isBot && (size === 'intro' || size === 'sm') ? (
        <IconBot className={size === 'intro' ? 'w-5 h-5' : 'w-4 h-4 text-[#00D4FF]'} />
      ) : (
        <span className="player-avatar__initial">{avatarFallbackText(name, size)}</span>
      )}
      {children}
    </span>
  );
}

interface StyledPlayerNameProps {
  name: string;
  nameStyle?: NameStyleId | string | null;
  playerTitle?: PlayerTitleId | string | null;
  isBot?: boolean;
  suffix?: ReactNode;
  showTitle?: boolean;
  className?: string;
  nameClassName?: string;
  titleClassName?: string;
}

export function StyledPlayerName({
  name,
  nameStyle,
  playerTitle,
  isBot = false,
  suffix,
  showTitle = false,
  className = '',
  nameClassName = '',
  titleClassName = '',
}: StyledPlayerNameProps) {
  const { locale } = useI18n();
  const styleClass = isBot ? 'player-name-fx--classique' : resolveNameStyleClass(nameStyle);
  const titleLabel = isBot ? null : resolvePlayerTitleLabel(playerTitle, locale);

  return (
    <span className={`inline-flex flex-col min-w-0 max-w-full ${className}`.trim()}>
      <span className="inline-flex items-baseline gap-1 min-w-0 max-w-full">
        <span className={`player-name-fx ${styleClass} truncate ${nameClassName}`.trim()}>
          {name}
        </span>
        {suffix}
      </span>
      {showTitle && titleLabel && (
        <span className={`player-title-tag truncate ${titleClassName}`.trim()}>
          {titleLabel}
        </span>
      )}
    </span>
  );
}
