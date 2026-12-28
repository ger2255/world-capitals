export const POINTS_CORRECT = 10;
/** Bonus granted when the streak reaches exactly this length. */
export const STREAK_BONUSES = Object.freeze({ 3: 5, 5: 10 });

/** Scores one answer. Each bonus is given once per streak; a mistake resets it. */
export function scoreAnswer(isCorrect, previousStreak) {
  if (!isCorrect) return { points: 0, bonus: 0, streak: 0 };
  const streak = previousStreak + 1;
  const bonus = STREAK_BONUSES[streak] ?? 0;
  return { points: POINTS_CORRECT + bonus, bonus, streak };
}

export function accuracy(correct, answered) {
  return answered > 0 ? Math.round((correct / answered) * 100) : 0;
}
