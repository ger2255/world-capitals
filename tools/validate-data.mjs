// Checks data/countries.json. Exits with code 1 when anything is wrong.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONTINENTS } from '../js/config.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const REQUIRED = ['id', 'country_he', 'country_en', 'capital_he', 'capital_en', 'continent_he', 'flag', 'fact_he'];
const MIN_COUNTRIES = 120;
// Capitals that are often confused with a larger city.
const MUST_BE = {
  AU: 'Canberra', BR: 'Brasília', TR: 'Ankara', CA: 'Ottawa', CH: 'Bern', KZ: 'Astana',
  NZ: 'Wellington', MA: 'Rabat', NG: 'Abuja', VN: 'Hanoi', PK: 'Islamabad', TZ: 'Dodoma',
  CI: 'Yamoussoukro', MM: 'Naypyidaw', US: 'Washington, D.C.', IN: 'New Delhi', BI: 'Gitega',
};

const errors = [];
const fail = (id, message) => errors.push(`${id}: ${message}`);
const countries = JSON.parse(readFileSync(`${root}/data/countries.json`, 'utf8'));
const byId = new Map(countries.map((c) => [c.id, c]));

if (countries.length < MIN_COUNTRIES) fail('database', `only ${countries.length} countries`);

for (const c of countries) {
  for (const key of REQUIRED) {
    if (typeof c[key] !== 'string' || !c[key].trim() || c[key] !== c[key].trim()) fail(c.id, `bad ${key}`);
  }
  if (!/^[A-Z]{2}$/.test(c.id)) fail(c.id, 'id is not ISO 3166-1 alpha-2');
  for (const key of ['country_he', 'capital_he', 'fact_he']) {
    if (!/[א-ת]/.test(c[key])) fail(c.id, `${key} is not Hebrew`);
  }
  if (!CONTINENTS.includes(c.continent_he)) fail(c.id, `unknown continent ${c.continent_he}`);
  if (![1, 2, 3].includes(c.difficulty)) fail(c.id, 'difficulty must be 1, 2 or 3');
  for (const key of ['capital_quiz', 'flag_quiz']) {
    if (typeof c[key] !== 'boolean') fail(c.id, `${key} must be boolean`);
    else if (!c[key] && !c.note_he) fail(c.id, `${key} is off without an explanation in note_he`);
  }
  if (c.flag !== `assets/flags/${c.id.toLowerCase()}.svg`) fail(c.id, 'flag path does not match id');
  else if (!existsSync(`${root}/${c.flag}`)) fail(c.id, `missing ${c.flag}`);
  else if (!readFileSync(`${root}/${c.flag}`, 'utf8').includes('<svg')) fail(c.id, 'flag is not SVG');
  for (const other of c.similar_flags ?? []) {
    if (!byId.get(other)?.similar_flags?.includes(c.id)) fail(c.id, `similar_flags not mutual with ${other}`);
  }
  // A capital that spells out the country name gives the answer away.
  const words = (text) => text.split(/[\s-]+/);
  const [country, capital] = [words(c.country_he), words(c.capital_he)];
  const contains = (a, b) => b.every((w) => a.includes(w));
  if (c.capital_quiz && (contains(country, capital) || contains(capital, country))) {
    fail(c.id, 'capital question gives away its answer');
  }
}

const unique = (list, key) => {
  const seen = new Map();
  for (const c of list) {
    if (seen.has(c[key])) fail(c.id, `duplicate ${key} with ${seen.get(c[key])}`);
    seen.set(c[key], c.id);
  }
};
for (const key of ['id', 'country_he', 'country_en']) unique(countries, key);
for (const key of ['capital_he', 'capital_en']) unique(countries.filter((c) => c.capital_quiz), key);

for (const [id, capital] of Object.entries(MUST_BE)) {
  if (byId.get(id)?.capital_en !== capital) fail(id, `capital must be ${capital}`);
}
for (const continent of CONTINENTS) {
  if (!countries.some((c) => c.continent_he === continent)) fail('database', `no country in ${continent}`);
}
for (const file of readdirSync(`${root}/assets/flags`)) {
  if (file.endsWith('.svg') && !byId.has(file.slice(0, 2).toUpperCase())) fail(file, 'flag without a country');
}

if (errors.length) {
  console.error(`Data validation failed (${errors.length}):\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
const playable = (key) => countries.filter((c) => c[key]).length;
console.log(
  `Data OK: ${countries.length} countries, ${playable('capital_quiz')} in capital questions, ${playable('flag_quiz')} in flag questions.`,
);
