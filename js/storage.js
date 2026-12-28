import { ACHIEVEMENTS, newlyEarned } from './achievements.js';

export const STATS_KEY = 'mesaviv-laolam:stats';
export const SETTINGS_KEY = 'mesaviv-laolam:settings';
export const SCHEMA_VERSION = 1;

export const emptyStats = () => ({
  version: SCHEMA_VERSION,
  games: 0,
  answered: 0,
  correct: 0,
  points: 0,
  highScore: 0,
  bestTimed: 0,
  achievements: [],
});

export const defaultSettings = () => ({ gameSounds: false, buttonSounds: false });

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);

/** Rebuilds a valid record from anything found in storage. */
export function sanitizeStats(raw) {
  const stats = emptyStats();
  if (!isObject(raw)) return stats;
  for (const key of ['games', 'answered', 'points', 'highScore', 'bestTimed']) {
    stats[key] = count(raw[key]);
  }
  stats.correct = Math.min(count(raw.correct), stats.answered);
  const known = Array.isArray(raw.achievements) ? raw.achievements : [];
  stats.achievements = ACHIEVEMENTS.map((a) => a.id).filter((id) => known.includes(id));
  return stats;
}

export function sanitizeSettings(raw) {
  const settings = defaultSettings();
  if (!isObject(raw)) return settings;
  for (const key of Object.keys(settings)) {
    if (typeof raw[key] === 'boolean') settings[key] = raw[key];
  }
  return settings;
}

/** localStorage, or an in-memory stand-in when the browser blocks it. */
function defaultBackend() {
  try {
    const probe = 'mesaviv-laolam:probe';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null;
  }
}

export class PlayerStore {
  constructor(backend = defaultBackend()) {
    this.backend = backend;
    this.memory = new Map();
    this.persistent = Boolean(backend);
  }

  read(key) {
    try {
      const text = this.persistent ? this.backend.getItem(key) : this.memory.get(key);
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  }

  write(key, value) {
    const text = JSON.stringify(value);
    this.memory.set(key, text);
    if (!this.persistent) return;
    try {
      this.backend.setItem(key, text);
    } catch {
      this.persistent = false; // quota or privacy mode: keep playing from memory
    }
  }

  get stats() {
    return sanitizeStats(this.read(STATS_KEY));
  }

  get settings() {
    return sanitizeSettings(this.read(SETTINGS_KEY));
  }

  saveSettings(patch) {
    const settings = sanitizeSettings({ ...this.settings, ...patch });
    this.write(SETTINGS_KEY, settings);
    return settings;
  }

  /** Saves one answer and returns the IDs of achievements it unlocked. */
  recordAnswer({ isCorrect, points }) {
    const stats = this.stats;
    stats.answered += 1;
    stats.correct += isCorrect ? 1 : 0;
    stats.points += points;
    const unlocked = newlyEarned(stats);
    stats.achievements.push(...unlocked);
    this.write(STATS_KEY, stats);
    return unlocked;
  }

  /** Saves a completed game and reports which records it broke. */
  recordGame({ score, timed }) {
    const stats = this.stats;
    const records = {
      highScore: score > stats.highScore,
      bestTimed: timed && score > stats.bestTimed,
    };
    stats.games += 1;
    stats.highScore = Math.max(stats.highScore, score);
    if (timed) stats.bestTimed = Math.max(stats.bestTimed, score);
    this.write(STATS_KEY, stats);
    return records;
  }

  resetStats() {
    this.write(STATS_KEY, emptyStats());
  }
}
