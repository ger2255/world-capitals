/** Ordered from first to highest; the last one unlocked is the player's level. */
export const ACHIEVEMENTS = Object.freeze([
  { id: 'beginner', icon: 'compass', title: 'מתחיל', text: 'עונים על 10 שאלות', target: 10 },
  { id: 'explorer', icon: 'globe', title: 'חוקר עולם', text: 'עונים על 50 שאלות', target: 50 },
  { id: 'expert', icon: 'map', title: 'מומחה גיאוגרפיה', text: 'עונים על 100 שאלות', target: 100 },
  {
    id: 'champion',
    icon: 'trophy',
    title: 'אלוף העולם',
    text: 'מגיעים ל-90% דיוק לפחות, אחרי 100 שאלות או יותר',
    target: 100,
    minAccuracy: 0.9,
  },
]);

export function isEarned(achievement, stats) {
  if (stats.answered < achievement.target) return false;
  // Compare exact counts: a rounded percentage would unlock at 89.5%.
  return !achievement.minAccuracy || stats.correct >= stats.answered * achievement.minAccuracy;
}

/** IDs earned now that the player does not hold yet. */
export function newlyEarned(stats) {
  return ACHIEVEMENTS.filter((a) => !stats.achievements.includes(a.id) && isEarned(a, stats)).map(
    (a) => a.id,
  );
}

export function currentLevel(stats) {
  return ACHIEVEMENTS.findLast((a) => stats.achievements.includes(a.id)) ?? null;
}
