/**
 * Multiplayer ELO rating (Phase 4).
 *
 * La Mappe games have one winner and N−1 losers (no fine-grained placement),
 * so we model the game as: the winner placed 1st and every other participant
 * tied below them. We use the classic ELO expectation formula extended to a
 * field of players via a *pairwise* sum, which keeps the update deterministic
 * and (before integer rounding) zero-sum across the table.
 *
 * For a player i with rating Rᵢ facing opponents j:
 *   - Expected score vs j:  Eᵢⱼ = 1 / (1 + 10^((Rⱼ − Rᵢ) / 400))
 *   - Actual score vs j:    Sᵢⱼ = 1 if i is the winner, 0 if j is the winner,
 *                                  0.5 when both i and j are (tied) losers.
 *   - Rating change:        ΔRᵢ = K · Σⱼ (Sᵢⱼ − Eᵢⱼ) / (n − 1)
 *
 * Normalising by (n − 1) keeps K on the same scale as a 1v1 match regardless of
 * table size. Because every pair contributes a combined actual score of 1 and a
 * combined expected score of 1, the raw deltas sum to 0 — rating is only ever
 * redistributed, never created. New ratings are rounded to integers and clamped
 * to a sane floor so a long losing streak can't drive a rating absurdly low or
 * ever produce NaN.
 */

/** Standard K-factor. Constant for determinism. */
export const ELO_K_FACTOR = 24;
/** Ratings never drop below this floor. */
export const ELO_FLOOR = 100;
/** Starting rating for every new account. */
export const ELO_DEFAULT = 1000;

export interface EloEntry {
  userId: string;
  rating: number;
}

/**
 * Computes new ELO ratings for a finished game. `winnerUserId` placed 1st; all
 * other entries are treated as tied losers. Returns a map of userId → new
 * (rounded, floored) rating. With fewer than 2 entries, or no winner present in
 * the field, ratings are returned unchanged (a degenerate game adjusts nothing).
 */
export function computeEloUpdates(
  entries: EloEntry[],
  winnerUserId: string | null,
): Map<string, number> {
  const result = new Map<string, number>();
  const n = entries.length;

  // Nothing meaningful to rate with a lone participant — return ratings as-is.
  if (n < 2) {
    for (const e of entries) result.set(e.userId, clampRating(e.rating));
    return result;
  }

  const hasWinner =
    winnerUserId != null && entries.some((e) => e.userId === winnerUserId);

  for (const self of entries) {
    let expected = 0;
    let actual = 0;

    for (const opp of entries) {
      if (opp.userId === self.userId) continue;

      expected += 1 / (1 + 10 ** ((opp.rating - self.rating) / 400));

      // Pairwise actual score: winner beats everyone, losers tie each other.
      let s: number;
      if (!hasWinner) {
        s = 0.5;
      } else if (self.userId === winnerUserId) {
        s = 1;
      } else if (opp.userId === winnerUserId) {
        s = 0;
      } else {
        s = 0.5;
      }
      actual += s;
    }

    const delta = (ELO_K_FACTOR * (actual - expected)) / (n - 1);
    const next = self.rating + delta;
    result.set(self.userId, clampRating(next));
  }

  return result;
}

/** Rounds to an integer, guards against NaN/Infinity, and applies the floor. */
function clampRating(rating: number): number {
  if (!Number.isFinite(rating)) return ELO_DEFAULT;
  return Math.max(ELO_FLOOR, Math.round(rating));
}
