import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONTINENTS, DIFFICULTIES, MODES } from '../js/config.js';
import { QuestionGenerator, isEligible } from '../js/questions.js';
import { GameSession } from '../js/game-engine.js';
import { scoreAnswer } from '../js/scoring.js';
import { ACHIEVEMENTS, currentLevel, isEarned } from '../js/achievements.js';
import { PlayerStore, STATS_KEY, SETTINGS_KEY, emptyStats, sanitizeStats } from '../js/storage.js';
import { renderedServiceWorker, currentServiceWorker } from '../tools/update-precache.mjs';

const countries = JSON.parse(readFileSync(new URL('../data/countries.json', import.meta.url), 'utf8'));
const byId = new Map(countries.map((c) => [c.id, c]));

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function fakeClock() {
  const clock = { time: 0, timers: new Map(), nextId: 1 };
  clock.options = {
    now: () => clock.time,
    setTimer: (fn) => (clock.timers.set(clock.nextId, fn), clock.nextId++),
    clearTimer: (id) => clock.timers.delete(id),
  };
  clock.advance = (ms) => {
    clock.time += ms;
    [...clock.timers.values()].forEach((fn) => fn());
  };
  return clock;
}

const fakeStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};

const wrongId = (q) => q.options.find((o) => o.id !== q.correctId).id;

function everyConfiguration() {
  return Object.values(MODES).flatMap((mode) =>
    Object.keys(DIFFICULTIES).flatMap((difficulty) =>
      (mode.needsContinent ? CONTINENTS : [null]).map((continent) => ({ mode, difficulty, continent })),
    ),
  );
}

test('every mode, level and continent makes valid, non-repeating questions', () => {
  for (const { mode, difficulty, continent } of everyConfiguration()) {
    for (let seed = 1; seed <= 40; seed += 1) {
      const generator = new QuestionGenerator({ countries, types: mode.types, difficulty, continent, rng: seeded(seed) });
      const keys = new Set();
      const name = `${mode.id}/${difficulty}/${continent}`;
      for (let i = 0; i < 10; i += 1) {
        const q = generator.next();
        assert.ok(!keys.has(q.key), `${name} repeated ${q.key}`);
        keys.add(q.key);
        assert.equal(q.options.length, 4, name);
        assert.equal(new Set(q.options.map((o) => o.label)).size, 4, name);
        assert.equal(q.options.filter((o) => o.id === q.correctId).length, 1, name);
        for (const { id } of q.options) {
          assert.ok(isEligible(byId.get(id), q.type), `${name} used excluded ${id}`);
          if (continent) assert.equal(byId.get(id).continent_he, continent);
          if (q.type === 'flag') assert.ok(!q.country.similar_flags?.includes(id));
        }
      }
    }
  }
});

test('correct answers are spread over all four positions', () => {
  const generator = new QuestionGenerator({ countries, types: ['flag'], difficulty: 'medium', rng: seeded(7) });
  const positions = [0, 0, 0, 0];
  for (let i = 0; i < 2000; i += 1) {
    const q = generator.next();
    positions[q.options.findIndex((o) => o.id === q.correctId)] += 1;
  }
  positions.forEach((n) => assert.ok(n > 400 && n < 600, positions.join()));
});

test('an exhausted pool starts over without back-to-back repeats', () => {
  const generator = new QuestionGenerator({ countries, types: ['capital'], difficulty: 'easy', continent: 'דרום אמריקה', rng: seeded(3) });
  let last = null;
  for (let i = 0; i < 200; i += 1) {
    const q = generator.next();
    assert.notEqual(q.country.id, last);
    last = q.country.id;
  }
});

test('levels use their curated tiers', () => {
  const tiers = (difficulty) => {
    const g = new QuestionGenerator({ countries, types: ['flag'], difficulty, rng: seeded(5) });
    return Array.from({ length: 30 }, () => g.next().country.difficulty);
  };
  assert.ok(tiers('easy').every((t) => t === 1));
  assert.ok(tiers('medium').every((t) => t <= 2));
  assert.ok(tiers('hard').every((t) => t >= 2));
});

test('scoring: base points, bonuses at 3 and 5, reset on a mistake', () => {
  let streak = 0;
  const points = [true, true, true, true, true, true, false, true, true, true].map((ok) => {
    const r = scoreAnswer(ok, streak);
    streak = r.streak;
    return r.points;
  });
  assert.deepEqual(points, [10, 10, 15, 10, 20, 10, 0, 10, 10, 15]);
});

test('a regular game ends after 10 questions and ignores extra input', () => {
  let results = 0;
  const s = new GameSession({ countries, mode: 'capital', difficulty: 'easy', rng: seeded(1), onFinish: () => (results += 1) });
  s.start();
  for (let i = 0; i < 10; i += 1) {
    assert.equal(s.next(), null, 'cannot skip an unanswered question');
    assert.equal(s.answer('nope'), null);
    assert.ok(s.answer(s.question.correctId));
    assert.equal(s.answer(s.question.correctId), null, 'second click must not score');
    s.next();
  }
  assert.equal(s.state, 'finished');
  assert.equal(s.answer(s.question.correctId), null);
  s.next();
  s.finish();
  assert.equal(results, 1);
  assert.equal(s.summary().score, 115);
});

test('mistakes are counted and listed', () => {
  const s = new GameSession({ countries, mode: 'flag', difficulty: 'hard', rng: seeded(2) });
  s.start();
  assert.equal(s.answer(wrongId(s.question)).isCorrect, false);
  assert.equal(s.summary().incorrect, 1);
  assert.equal(s.summary().mistakes.length, 1);
  assert.equal(s.score, 0);
});

test('timed game stops its timer on expiry and rejects late answers', () => {
  const clock = fakeClock();
  let results = 0;
  const s = new GameSession({ countries, mode: 'timed', difficulty: 'easy', rng: seeded(4), ...clock.options, onFinish: () => (results += 1) });
  s.start();
  clock.advance(59_900);
  assert.ok(s.answer(s.question.correctId));
  s.next();
  clock.time += 200; // deadline passed, but no tick has run yet
  assert.equal(s.answer(s.question.correctId), null);
  assert.equal(s.state, 'finished');
  assert.equal(clock.timers.size, 0);
  clock.advance(5000);
  assert.equal(results, 1);
  assert.equal(s.score, 10);
});

test('expiry during feedback finishes once; abort shows no results', () => {
  const clock = fakeClock();
  let results = 0;
  const make = () => new GameSession({ countries, mode: 'timed', difficulty: 'easy', ...clock.options, onFinish: () => (results += 1) });
  const a = make();
  a.start();
  a.answer(a.question.correctId);
  clock.advance(60_000);
  assert.equal(a.next(), null);
  assert.equal(results, 1);
  const b = make();
  b.start();
  b.abort();
  clock.advance(60_000);
  assert.equal(results, 1);
  assert.equal(clock.timers.size, 0);
});

test('achievements unlock exactly at their conditions', () => {
  const [beginner, explorer, expert, champion] = ACHIEVEMENTS;
  assert.ok(!isEarned(beginner, { answered: 9, correct: 9 }) && isEarned(beginner, { answered: 10, correct: 0 }));
  assert.ok(!isEarned(explorer, { answered: 49, correct: 0 }) && isEarned(explorer, { answered: 50, correct: 0 }));
  assert.ok(!isEarned(expert, { answered: 99, correct: 99 }) && isEarned(expert, { answered: 100, correct: 0 }));
  assert.ok(!isEarned(champion, { answered: 99, correct: 99 }));
  assert.ok(!isEarned(champion, { answered: 200, correct: 179 })); // 89.5%
  assert.ok(isEarned(champion, { answered: 200, correct: 180 }));
});

test('statistics persist, unlock achievements once, and reset', () => {
  const backend = fakeStorage();
  const store = new PlayerStore(backend);
  const unlocked = Array.from({ length: 12 }, () => store.recordAnswer({ isCorrect: true, points: 10 })).flat();
  assert.deepEqual(unlocked, ['beginner']);
  assert.deepEqual(store.recordGame({ score: 90, timed: false }), { highScore: true, bestTimed: false });
  assert.deepEqual(store.recordGame({ score: 50, timed: true }), { highScore: false, bestTimed: true });
  const reloaded = new PlayerStore(backend).stats;
  assert.deepEqual(reloaded, { ...emptyStats(), games: 2, answered: 12, correct: 12, points: 120, highScore: 90, bestTimed: 50, achievements: ['beginner'] });
  assert.equal(currentLevel(reloaded).id, 'beginner');
  store.saveSettings({ gameSounds: true });
  store.resetStats();
  assert.deepEqual(store.stats, emptyStats());
  assert.equal(store.settings.gameSounds, true);
});

test('damaged or blocked storage never breaks the game', () => {
  for (const bad of ['{oops', 'null', '[]', '"x"', '{"games":-4,"answered":"9","correct":1e99,"achievements":{}}']) {
    const store = new PlayerStore(fakeStorage({ [STATS_KEY]: bad, [SETTINGS_KEY]: bad }));
    assert.deepEqual(store.stats, emptyStats(), bad);
    store.recordAnswer({ isCorrect: true, points: 10 });
    assert.equal(store.stats.answered, 1);
  }
  assert.equal(sanitizeStats({ answered: 5, correct: 9 }).correct, 5);
  const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  for (const backend of [full, null]) {
    const store = new PlayerStore(backend);
    store.recordAnswer({ isCorrect: true, points: 10 });
    store.recordAnswer({ isCorrect: true, points: 10 });
    assert.equal(store.stats.answered, 2);
  }
});

test('service worker precache list and version match the files', () => {
  assert.equal(currentServiceWorker(), renderedServiceWorker(), 'run: npm run precache');
});
