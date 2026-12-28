import { QUESTION_TYPES, DIFFICULTIES } from './config.js';

const OPTIONS_PER_QUESTION = 4;
/** A pool with fewer countries than this is widened with the next closest tier. */
const MIN_POOL_COUNTRIES = 10;

export function shuffle(items, rng = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function weightedPick(items, weightOf, rng) {
  const total = items.reduce((sum, item) => sum + weightOf(item), 0);
  let roll = rng() * total;
  for (const item of items) {
    roll -= weightOf(item);
    if (roll < 0) return item;
  }
  return items[items.length - 1];
}

/** Whether a country may be used, as question or option, in this question type. */
export function isEligible(country, type) {
  return type === QUESTION_TYPES.FLAG ? country.flag_quiz : country.capital_quiz;
}

/**
 * Tier weights for a set of countries. Small regions (for example Oceania on
 * "easy") do not have enough countries in the requested tiers, so neighbouring
 * tiers are added with a low weight until the pool is large enough.
 */
export function resolveWeights(countries, difficultyId) {
  const base = DIFFICULTIES[difficultyId].weights;
  const weights = { ...base };
  const size = () => countries.filter((c) => weights[c.difficulty]).length;
  const order = difficultyId === 'hard' ? [2, 1] : [2, 3];
  for (const tier of order) {
    if (size() >= MIN_POOL_COUNTRIES) break;
    if (!weights[tier]) weights[tier] = 0.25;
  }
  return weights;
}

/** Produces questions for one session and remembers what was already asked. */
export class QuestionGenerator {
  constructor({ countries, types, difficulty, continent = null, rng = Math.random }) {
    this.rng = rng;
    this.region = continent
      ? countries.filter((c) => c.continent_he === continent)
      : [...countries];
    this.weights = resolveWeights(this.region, difficulty);
    this.candidates = types.flatMap((type) =>
      this.region
        .filter((c) => this.weights[c.difficulty] && isEligible(c, type))
        .map((country) => ({ type, country, key: `${type}:${country.id}` })),
    );
    if (!this.candidates.length) throw new Error('No questions match this selection');
    this.usedKeys = new Set();
    this.usedCountries = new Set();
    this.lastCountryId = null;
  }

  next() {
    let open = this.candidates.filter((c) => !this.usedKeys.has(c.key));
    if (!open.length) {
      // Everything was asked: start over, but never repeat back to back.
      this.usedKeys.clear();
      this.usedCountries.clear();
      open = this.candidates.filter((c) => c.country.id !== this.lastCountryId);
    }
    // Prefer countries not seen yet, so one answer never gives away another.
    const fresh = open.filter((c) => !this.usedCountries.has(c.country.id));
    const pool = fresh.length ? fresh : open;

    // Choose the type first so that mixed modes stay balanced.
    const types = [...new Set(pool.map((c) => c.type))];
    const type = types[Math.floor(this.rng() * types.length)];
    const pick = weightedPick(
      pool.filter((c) => c.type === type),
      (c) => this.weights[c.country.difficulty],
      this.rng,
    );

    this.usedKeys.add(pick.key);
    this.usedCountries.add(pick.country.id);
    this.lastCountryId = pick.country.id;
    return this.build(pick);
  }

  build({ type, country, key }) {
    const label = (c) => (type === QUESTION_TYPES.CAPITAL ? c.capital_he : c.country_he);
    const lookalikes = type === QUESTION_TYPES.FLAG ? country.similar_flags ?? [] : [];
    const allowed = (c) =>
      c.id !== country.id && isEligible(c, type) && !lookalikes.includes(c.id);
    // Wrong options come from the same tiers as the questions, then from anywhere in the region.
    const inTier = this.region.filter((c) => allowed(c) && this.weights[c.difficulty]);
    const others = this.region.filter((c) => allowed(c) && !this.weights[c.difficulty]);

    const options = [country];
    const labels = new Set([label(country)]);
    for (const c of [...shuffle(inTier, this.rng), ...shuffle(others, this.rng)]) {
      if (options.length === OPTIONS_PER_QUESTION) break;
      if (labels.has(label(c))) continue;
      labels.add(label(c));
      options.push(c);
    }

    return {
      key,
      type,
      country,
      correctId: country.id,
      options: shuffle(options, this.rng).map((c) => ({ id: c.id, label: label(c) })),
    };
  }
}
