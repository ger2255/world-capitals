/** HTML builders. They receive plain data and return markup; no state here. */
import { MODES, CONTINENTS, DIFFICULTIES, QUESTION_TYPES } from './config.js';
import { ACHIEVEMENTS, currentLevel } from './achievements.js';
import { accuracy } from './scoring.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (text) => String(text).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
export const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const number = (value) => value.toLocaleString('he-IL');

const tile = (label, value) => `<div class="tile"><dt>${label}</dt><dd>${value}</dd></div>`;
const percent = (stats) => (stats.answered ? `<bdi>${accuracy(stats.correct, stats.answered)}%</bdi>` : '–');

export function menuStats(stats) {
  return [
    tile('השיא האישי', number(stats.highScore)),
    tile('משחקים', number(stats.games)),
    tile('תשובות נכונות', percent(stats)),
    tile('הדרגה שלי', currentLevel(stats)?.title ?? 'בתחילת הדרך'),
  ].join('');
}

export function menuModes() {
  return Object.values(MODES)
    .map(
      (m) => `<button class="mode-card" type="button" data-mode="${m.id}">
        <span class="mode-icon">${icon(m.icon)}</span>
        <span class="mode-title">${m.title}</span><span class="mode-text">${m.short}</span></button>`,
    )
    .join('');
}

export function modeList() {
  return Object.values(MODES)
    .map(
      (m) => `<button class="choice" type="button" data-mode="${m.id}">
        <span class="mode-icon">${icon(m.icon)}</span>
        <span class="choice-text"><strong>${m.title}</strong><span>${m.short}</span><small>${m.details}</small></span></button>`,
    )
    .join('');
}

export function continentList(countries) {
  return CONTINENTS.map((name) => {
    const total = countries.filter((c) => c.continent_he === name).length;
    return `<button class="continent" type="button" data-continent="${name}"><strong>${name}</strong><span>${total} מדינות</span></button>`;
  }).join('');
}

export function difficultyList() {
  return Object.values(DIFFICULTIES)
    .map(
      (d, i) => `<button class="choice" type="button" data-difficulty="${d.id}">
        <span class="level" aria-hidden="true">${[0, 1, 2].map((n) => `<i class="${n <= i ? 'on' : ''}"></i>`).join('')}</span>
        <span class="choice-text"><strong>${d.title} – ${d.audience}</strong><span>${d.text}</span></span></button>`,
    )
    .join('');
}

export function questionTexts({ type, country }) {
  if (type === QUESTION_TYPES.CAPITAL) return { prompt: 'מהי עיר הבירה של', subject: `${country.country_he}?` };
  if (type === QUESTION_TYPES.COUNTRY) return { prompt: 'לאיזו מדינה שייכת הבירה', subject: `${country.capital_he}?` };
  return { prompt: 'לאיזו מדינה שייך הדגל?', subject: '' };
}

export function answers(options) {
  return options
    .map(
      (o, i) => `<button class="answer" type="button" data-answer="${o.id}">
        <span class="answer-key" aria-hidden="true">${i + 1}</span><span class="answer-label">${esc(o.label)}</span></button>`,
    )
    .join('');
}

const PRAISE = ['מצוין!', 'נכון מאוד!', 'יפה מאוד!', 'בול!', 'כל הכבוד!'];

export function correctAnswerText({ type, country }) {
  if (type === QUESTION_TYPES.FLAG) return `זהו הדגל של ${country.country_he}`;
  return `${country.capital_he} היא הבירה של ${country.country_he}`;
}

export function feedback(outcome) {
  const { isCorrect, question, points, bonus, streak } = outcome;
  const { country } = question;
  const title = isCorrect ? PRAISE[Math.floor(Math.random() * PRAISE.length)] : 'לא הפעם';
  const earned = !isCorrect
    ? ''
    : `<p class="earned"><bdi dir="ltr">+${points}</bdi> נקודות${bonus ? `, כולל בונוס <bdi>${bonus}</bdi> על ${streak} ברצף` : ''}</p>`;
  const note = country.note_he ? `<p class="note">${esc(country.note_he)}</p>` : '';
  return `<img class="feedback-flag" src="${country.flag}" alt="" width="80" height="60">
    <div><h2>${icon(isCorrect ? 'check' : 'close')}${title}</h2>
    <p class="solution">${isCorrect ? '' : 'התשובה הנכונה: '}${esc(correctAnswerText(question))}.</p>
    ${earned}<p class="fact">${esc(country.fact_he)}</p>${note}</div>`;
}

export function resultsTitle({ answered, accuracy: percentCorrect, timed }) {
  if (!answered) return 'הזמן נגמר';
  if (percentCorrect === 100) return 'מושלם! בלי אף טעות';
  if (percentCorrect >= 80) return 'איזה ידע!';
  if (percentCorrect >= 50) return 'עבודה יפה!';
  return timed ? 'הזמן נגמר' : 'סיימתם את המסע';
}

export function gameContext({ mode, difficulty, continent }) {
  return [MODES[mode].title, continent, difficulty && `רמה: ${DIFFICULTIES[difficulty].title}`]
    .filter(Boolean)
    .join(' · ');
}

export function resultsStats(summary) {
  return [
    tile('תשובות נכונות', `${summary.correct} מתוך ${summary.answered}`),
    tile('דיוק', summary.answered ? `<bdi>${summary.accuracy}%</bdi>` : '–'),
    tile('הרצף הארוך', summary.bestStreak),
  ].join('');
}

export const news = (items) => items.map((item) => `<li>${esc(item)}</li>`).join('');

export function mistakes(questions) {
  if (!questions.length) return '';
  const rows = questions
    .map(
      (q) => `<li><img src="${q.country.flag}" alt="" width="56" height="42" loading="lazy">
        <span>${esc(correctAnswerText(q))}</span></li>`,
    )
    .join('');
  return `<h2 class="section-title">כדאי לזכור לפעם הבאה</h2><ul class="mistakes">${rows}</ul>`;
}

export function statsList(stats) {
  return [
    tile('משחקים שהושלמו', number(stats.games)),
    tile('שאלות שנענו', number(stats.answered)),
    tile('תשובות נכונות', number(stats.correct)),
    tile('תשובות שגויות', number(stats.answered - stats.correct)),
    tile('אחוז דיוק', percent(stats)),
    tile('סך כל הנקודות', number(stats.points)),
    tile('שיא במשחק אחד', number(stats.highScore)),
    tile('שיא באתגר 60 שניות', number(stats.bestTimed)),
    tile('הישגים', `${stats.achievements.length} מתוך ${ACHIEVEMENTS.length}`),
  ].join('');
}

export function achievementList(stats) {
  return ACHIEVEMENTS.map((a) => {
    const earned = stats.achievements.includes(a.id);
    const done = Math.min(stats.answered, a.target);
    let progress = `${done} מתוך ${a.target} שאלות`;
    if (a.minAccuracy && stats.answered) progress += `, דיוק נוכחי <bdi>${accuracy(stats.correct, stats.answered)}%</bdi>`;
    return `<li class="stamp ${earned ? 'earned' : ''}">
      <span class="stamp-mark">${icon(a.icon)}</span>
      <div><h2>${a.title}</h2><p>${a.text}</p>
      ${earned ? '<p class="stamp-state">הושג!</p>' : `<div class="track" aria-hidden="true"><div class="track-fill" style="transform:scaleX(${done / a.target})"></div></div><p class="stamp-state">${progress}</p>`}</div></li>`;
  }).join('');
}
