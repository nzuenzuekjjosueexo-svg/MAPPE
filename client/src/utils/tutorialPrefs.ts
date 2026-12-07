const TUTORIAL_STATUS_KEY = 'lamappe_tutorial_status';

export type TutorialStatus = 'pending' | 'dismissed' | 'completed';

export function readTutorialStatus(): TutorialStatus {
  if (typeof window === 'undefined') return 'pending';
  try {
    const raw = window.localStorage.getItem(TUTORIAL_STATUS_KEY);
    if (raw === 'dismissed' || raw === 'completed') return raw;
    return 'pending';
  } catch {
    return 'pending';
  }
}

export function writeTutorialStatus(status: TutorialStatus): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TUTORIAL_STATUS_KEY, status);
  } catch {
    /* stockage indisponible (navigation privée) */
  }
}

export function shouldPromptTutorial(gamesPlayed: number | undefined): boolean {
  if (typeof gamesPlayed === 'number' && gamesPlayed > 0) return false;
  return readTutorialStatus() === 'pending';
}
