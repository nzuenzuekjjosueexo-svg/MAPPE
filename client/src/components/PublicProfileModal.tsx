import { FormEvent, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PublicProfileView } from '../types';
import { rankStyle } from '../utils/rank';
import { resolveBattleBannerClass } from '../utils/playerCosmetics';
import { translateRankLabel, useI18n } from '../i18n';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';
import { MatchHistoryList } from './MatchHistoryList';
import { IconCheck, IconTrophy } from './Icons';

interface PublicProfileModalProps {
  profile: PublicProfileView | null;
  loading: boolean;
  selfUserId: string | null;
  onClose: () => void;
  onAddFriend: (targetUserId: string) => Promise<{ ok: boolean; error?: string }>;
  onRespondFriend: (targetUserId: string, action: 'accept' | 'decline' | 'remove') => Promise<boolean>;
  onReportPlayer: (targetUserId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  onInspectPlayer?: (userId: string) => void;
}

export function PublicProfileModal({
  profile,
  loading,
  selfUserId,
  onClose,
  onAddFriend,
  onRespondFriend,
  onReportPlayer,
  onInspectPlayer,
}: PublicProfileModalProps) {
  const { locale, t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);
  const [reason, setReason] = useState<string>(t.publicProfile.reportReasons[0]);
  const [idCopied, setIdCopied] = useState(false);

  useEffect(() => {
    setNotice(null);
    setShowReport(false);
    setReason(t.publicProfile.reportReasons[0]);
    setIdCopied(false);
  }, [profile?.userId, t.publicProfile.reportReasons]);

  useEffect(() => {
    if (!profile && !loading) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [profile, loading, onClose]);

  if (!profile && !loading) return null;
  if (typeof document === 'undefined') return null;

  const isSelf = Boolean(profile && selfUserId && profile.userId === selfUserId);
  const badge = rankStyle(profile?.rank ?? null);
  const games = profile?.stats.gamesPlayed ?? 0;
  const wins = profile?.stats.wins ?? 0;
  const winRate = games > 0 ? Math.round((wins / games) * 100) : 0;

  const handleFriendAction = async () => {
    if (!profile || busy) return;
    setBusy(true);
    setNotice(null);
    if (profile.friendStatus === 'none') {
      const res = await onAddFriend(profile.userId);
      setNotice(res.ok ? t.friends.requestSent : (res.error ?? t.publicProfile.actionError));
    } else if (profile.friendStatus === 'pending_in') {
      const ok = await onRespondFriend(profile.userId, 'accept');
      if (ok) setNotice(t.publicProfile.acceptedNotice);
    } else if (profile.friendStatus === 'accepted') {
      const ok = await onRespondFriend(profile.userId, 'remove');
      if (ok) setNotice(t.publicProfile.removedNotice);
    }
    setBusy(false);
  };

  const handleReportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || busy) return;
    setBusy(true);
    const res = await onReportPlayer(profile.userId, reason);
    setBusy(false);
    if (res.ok) {
      setShowReport(false);
      setNotice(t.publicProfile.reportSent);
    } else {
      setNotice(res.error ?? t.publicProfile.reportError);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="public-profile-title"
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#151822] border border-white/12 p-5 sm:p-6 shadow-2xl space-y-4 animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {loading && !profile ? (
          <div className="py-12 text-center text-sm text-[#8D98A8]">
            {t.publicProfile.loading}
          </div>
        ) : profile ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <h2 id="public-profile-title" className="text-base font-display font-bold text-slate-50">
                {t.publicProfile.title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary min-h-[34px] px-3 rounded-lg text-xs"
              >
                {t.common.close}
              </button>
            </div>

            <div className={`rounded-2xl p-4 flex items-center gap-3.5 ${resolveBattleBannerClass(profile.battleBanner)}`}>
              <PlayerAvatar
                size="md"
                name={profile.displayName}
                avatarUrl={profile.avatarUrl}
                avatarFrame={profile.avatarFrame}
              />
              <div className="min-w-0 flex-1">
                <div className="text-lg font-display font-extrabold text-slate-50 leading-tight">
                  <StyledPlayerName
                    name={profile.displayName}
                    nameStyle={profile.nameStyle}
                    playerTitle={profile.playerTitle}
                    showTitle
                  />
                </div>
                <div className="text-xs text-[#C8D1DD] mt-1 flex flex-wrap items-center gap-1.5">
                  <IconTrophy className="w-3.5 h-3.5 shrink-0" style={{ color: badge.accentColor }} />
                  <span className={badge.textClass}>{translateRankLabel(badge.label, locale)}</span>
                  <span className="text-white/40">·</span>
                  <span>{t.common.levelWord} {profile.stats.level ?? 1}</span>
                  {profile.playerTag && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(profile.playerTag!).then(() => {
                          setIdCopied(true);
                          window.setTimeout(() => setIdCopied(false), 1600);
                        }).catch(() => {});
                      }}
                      title={t.publicProfile.copyIdTitle}
                      className="ml-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/35 hover:bg-black/55 border border-white/15 font-mono text-[0.68rem] text-slate-100 transition"
                    >
                      <span>{profile.playerTag}</span>
                      {idCopied && (
                        <span className="text-[0.62rem] font-sans text-emerald-300">{t.publicProfile.copied}</span>
                      )}
                    </button>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-xl font-display font-extrabold text-amber-300 tabular-nums">
                  {profile.stats.trophies ?? 0}
                </div>
                <div className="text-[0.65rem] text-[#C8D1DD] font-mono">
                  ELO {profile.stats.elo}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div className="studio-subcard p-2.5 text-center">
                <div className="text-base font-display font-bold text-slate-50 tabular-nums">{games}</div>
                <div className="text-[0.65rem] text-[#8D98A8]">{t.publicProfile.games}</div>
              </div>
              <div className="studio-subcard p-2.5 text-center">
                <div className="text-base font-display font-bold text-emerald-400 tabular-nums">{wins}</div>
                <div className="text-[0.65rem] text-[#8D98A8]">{t.publicProfile.wins}</div>
              </div>
              <div className="studio-subcard p-2.5 text-center">
                <div className="text-base font-display font-bold text-slate-100 tabular-nums">{winRate}%</div>
                <div className="text-[0.65rem] text-[#8D98A8]">{t.publicProfile.winRate}</div>
              </div>
              <div className="studio-subcard p-2.5 text-center">
                <div className="text-base font-display font-bold text-amber-300 tabular-nums">
                  {profile.stats.bestWinStreak ?? 0}
                </div>
                <div className="text-[0.65rem] text-[#8D98A8]">{t.publicProfile.bestStreak}</div>
              </div>
            </div>

            {!isSelf && (
              <div className="flex flex-wrap gap-2">
                {profile.friendStatus === 'pending_out' ? (
                  <span className="btn-secondary flex-1 min-h-[40px] px-3 rounded-xl text-xs opacity-75">
                    {t.publicProfile.inviteSent}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleFriendAction()}
                    className={[
                      'flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5',
                      profile.friendStatus === 'accepted'
                        ? 'btn-secondary text-emerald-300 border-emerald-400/35'
                        : 'btn-primary',
                    ].join(' ')}
                  >
                    {profile.friendStatus === 'accepted' && <IconCheck className="w-3.5 h-3.5" />}
                    <span>
                      {profile.friendStatus === 'none'
                        ? t.publicProfile.addFriend
                        : profile.friendStatus === 'pending_in'
                          ? t.publicProfile.acceptInvite
                          : t.publicProfile.removeFriend}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowReport((v) => !v)}
                  className="btn-secondary min-h-[40px] px-3 rounded-xl text-xs text-rose-300"
                >
                  {t.publicProfile.reportBtn}
                </button>
              </div>
            )}

            {notice && (
              <p
                role="status"
                className="px-3.5 py-2 rounded-xl text-xs bg-[#00D4FF]/10 border border-[#00D4FF]/30 text-[#00D4FF]"
              >
                {notice}
              </p>
            )}

            {showReport && (
              <form
                onSubmit={handleReportSubmit}
                className="studio-subcard p-3.5 flex flex-col gap-2.5 animate-fade-in"
              >
                <label className="text-xs font-semibold text-slate-200">
                  {t.publicProfile.reportReasonLabel}
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="mt-1.5 w-full px-3 py-2 rounded-xl bg-[#11131B] border border-white/10 text-xs text-slate-100 outline-none focus:border-[#00D4FF]"
                  >
                    {t.publicProfile.reportReasons.map((r) => (
                      <option key={r} value={r} className="bg-[#171922]">
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setShowReport(false)}
                    className="btn-secondary min-h-[34px] px-3 rounded-lg text-xs"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[34px] px-3.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 transition"
                  >
                    {t.publicProfile.sendReportBtn}
                  </button>
                </div>
              </form>
            )}

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8D98A8] mb-2">
                {t.publicProfile.recentMatches}
              </h3>
              <MatchHistoryList
                matches={profile.recentMatches}
                viewerUserId={profile.userId}
                selfUserId={selfUserId}
                onInspectPlayer={onInspectPlayer}
                emptyLabel={t.publicProfile.emptyMatches}
              />
            </div>
          </>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
