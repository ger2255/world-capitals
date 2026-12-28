import { MODES, SESSION_LENGTH, TIMED_SECONDS } from './config.js';
import { GameSession } from './game-engine.js';
import { PlayerStore } from './storage.js';
import { ACHIEVEMENTS } from './achievements.js';
import { Navigator } from './navigation.js';
import { SoundPlayer } from './sound.js';
import { setupPwa } from './pwa.js';
import * as views from './views.js';

const $ = (id) => document.getElementById(id);
/** In the timed mode the next question appears by itself after this delay. */
const AUTO_NEXT_MS = { correct: 1000, incorrect: 2200 };
const TOAST_MS = 4500;

const store = new PlayerStore();
const sound = new SoundPlayer(() => store.settings);
const screens = Object.fromEntries(
  [...document.querySelectorAll('.screen')].map((el) => [el.id.replace('screen-', ''), el]),
);

let countries = [];
let choice = { mode: null, continent: null, difficulty: null };
let session = null;
let lastResult = null;
let unlockedInGame = [];
let autoNextId = null;
let applyUpdate = null;

/* ---------- Screens ---------- */

const renderers = {
  menu() {
    $('menu-stats').innerHTML = views.menuStats(store.stats);
    offerUpdate();
  },
  difficulty() {
    if (!choice.mode) return 'menu';
    $('difficulty-context').textContent = views.gameContext({ ...choice, difficulty: null });
  },
  continent: () => (choice.mode ? undefined : 'menu'),
  game: () => (session?.isActive ? undefined : 'menu'),
  results: () => (lastResult ? undefined : 'menu'),
  stats() {
    const stats = store.stats;
    $('stats-list').innerHTML = views.statsList(stats);
    $('stats-hint').textContent = stats.answered ? '' : 'שחקו משחק ראשון, והנתונים יופיעו כאן.';
  },
  achievements() {
    $('achievement-list').innerHTML = views.achievementList(store.stats);
  },
  settings: renderSettings,
};

const nav = new Navigator({
  screens,
  onShow: (screen) => (screens[screen] ? renderers[screen]?.() : 'menu'),
  guard: () => {
    if (!session?.isActive) return false;
    askToQuit();
    return true;
  },
});

function renderSettings() {
  const { settings } = store;
  for (const key of Object.keys(settings)) $(`set-${key}`).checked = settings[key];
  const muted = !settings.gameSounds && !settings.buttonSounds;
  $('quick-sound').querySelector('use').setAttribute('href', muted ? '#i-mute' : '#i-sound');
  $('quick-sound').setAttribute('aria-label', muted ? 'הפעלת צלילים' : 'השתקת צלילים');
}

/* ---------- Game ---------- */

function chooseMode(mode) {
  choice = { mode, continent: null, difficulty: null };
  nav.go(MODES[mode].needsContinent ? 'continent' : 'difficulty');
}

function startGame({ replace = false } = {}) {
  clearTimeout(autoNextId);
  session?.abort();
  session = new GameSession({ countries, ...choice, onTick: renderTime, onFinish: showResults });
  session.start();
  unlockedInGame = [];
  $('game-timer').hidden = !session.isTimed;
  $('score-pop').textContent = '';
  renderSettings();
  renderQuestion();
  if (session.isTimed) renderTime(session.remainingMs);
  nav.go('game', { replace });
}

function renderQuestion() {
  const { question } = session;
  const { prompt, subject } = views.questionTexts(question);
  $('question-text').textContent = prompt;
  $('question-subject').textContent = subject;
  $('question-subject').hidden = !subject;
  const flag = $('question-flag');
  flag.hidden = question.type !== 'flag';
  if (flag.hidden) flag.removeAttribute('src');
  else flag.src = question.country.flag;

  $('answers').innerHTML = views.answers(question.options);
  $('feedback').hidden = true;
  $('announcer').textContent = '';
  renderScore();
  replay($('question-card'), 'enter');
}

function renderScore() {
  $('game-score').textContent = session.score;
  $('game-streak').textContent = session.streak;
  const position = session.answered + (session.state === 'question' ? 1 : 0);
  $('game-progress').textContent = session.isTimed ? `נענו ${session.answered}` : `שאלה ${position} מתוך ${SESSION_LENGTH}`;
  if (!session.isTimed) $('game-track').style.transform = `scaleX(${session.answered / SESSION_LENGTH})`;
}

function renderTime(ms) {
  const seconds = Math.ceil(ms / 1000);
  if ($('game-time').textContent !== String(seconds)) $('game-time').textContent = seconds;
  $('game-track').style.transform = `scaleX(${ms / (TIMED_SECONDS * 1000)})`;
  $('game-timer').classList.toggle('urgent', seconds <= 10);
}

function submitAnswer(optionId) {
  const outcome = session?.answer(optionId);
  if (!outcome) return;
  const unlocked = store.recordAnswer(outcome);
  const { isCorrect, question } = outcome;

  for (const button of $('answers').children) {
    const id = button.dataset.answer;
    // aria-disabled keeps the text readable to screen readers; the engine rejects repeats.
    button.setAttribute('aria-disabled', 'true');
    if (id === question.correctId) markAnswer(button, 'correct', 'check');
    else if (id === optionId) markAnswer(button, 'wrong', 'close');
  }

  const panel = $('feedback');
  $('feedback-body').innerHTML = views.feedback(outcome);
  panel.className = `feedback ${isCorrect ? 'is-correct' : 'is-wrong'}`;
  panel.hidden = false;
  $('next').textContent = session.isLastQuestion ? 'לתוצאות' : 'לשאלה הבאה';
  $('announcer').textContent = `${isCorrect ? 'נכון' : 'לא נכון'}. ${views.correctAnswerText(question)}.`;
  renderScore();
  if (isCorrect) {
    $('score-pop').textContent = `+${outcome.points}`;
    replay($('score-pop'), 'pop');
  }
  $('next').focus({ preventScroll: true });
  panel.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });

  sound.play(unlocked.length ? 'achievement' : isCorrect ? 'correct' : 'incorrect');
  unlockedInGame.push(...unlocked);
  unlocked.forEach(announceAchievement);
  if (session.isTimed) {
    autoNextId = setTimeout(nextQuestion, isCorrect ? AUTO_NEXT_MS.correct : AUTO_NEXT_MS.incorrect);
  }
}

function markAnswer(button, className, iconName) {
  button.classList.add(className);
  button.querySelector('.answer-key').innerHTML = views.icon(iconName);
}

function nextQuestion() {
  clearTimeout(autoNextId);
  if (!session?.next()) return; // finished: showResults already ran
  renderQuestion();
  window.scrollTo(0, 0);
  if (!document.querySelector('dialog[open]')) $('question-text').focus({ preventScroll: true });
}

function showResults(summary) {
  clearTimeout(autoNextId);
  lastResult = summary;
  $('quit-dialog').close();
  const records = store.recordGame(summary);
  $('results-title').textContent = views.resultsTitle(summary);
  $('results-context').textContent = views.gameContext(summary);
  $('results-score').textContent = summary.score;
  $('results-stats').innerHTML = views.resultsStats(summary);
  $('results-mistakes').innerHTML = views.mistakes(summary.mistakes);
  const news = unlockedInGame.map((id) => `הישג חדש: ${ACHIEVEMENTS.find((a) => a.id === id).title}`);
  if (records.highScore) news.unshift('שיא אישי חדש!');
  else if (records.bestTimed) news.unshift('שיא חדש באתגר 60 שניות!');
  $('results-news').innerHTML = views.news(news);
  $('toasts').replaceChildren(); // the results list the same achievements
  sound.play('finish');
  nav.go('results', { replace: true });
}

async function askToQuit() {
  if ((await ask($('quit-dialog'))) && session?.isActive) {
    clearTimeout(autoNextId);
    session.abort();
    nav.go('menu', { replace: true });
  }
}

/* ---------- Small helpers ---------- */

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Restarts a CSS animation class. */
function replay(element, className) {
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

/** Opens a dialog and resolves to true only when the player confirms. */
function ask(dialog) {
  if (dialog.open) return Promise.resolve(false);
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true });
  });
}

function toast(html, { sticky = false } = {}) {
  const element = document.createElement('div');
  element.className = 'toast';
  element.innerHTML = html;
  $('toasts').append(element);
  if (!sticky) setTimeout(() => element.remove(), TOAST_MS);
  return element;
}

function announceAchievement(id) {
  const { title, icon } = ACHIEVEMENTS.find((a) => a.id === id);
  toast(`<span class="stamp-mark small">${views.icon(icon)}</span><span>הישג חדש: <strong>${title}</strong></span>`);
}

/** Updates are offered on the menu only, never in the middle of a game. */
function offerUpdate() {
  if (!applyUpdate || nav.current === 'game' || document.querySelector('[data-update]')) return;
  const element = toast('<span>יש גרסה חדשה למשחק</span><button class="btn btn-accent" type="button" data-update>לעדכן</button>', { sticky: true });
  element.querySelector('button').addEventListener('click', applyUpdate);
}

/* ---------- Events ---------- */

document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { go, mode, continent, difficulty, answer } = button.dataset;
  if (answer === undefined) sound.play('button'); // answers have their own sounds
  if (go) nav.go(go);
  else if ('back' in button.dataset) nav.back();
  else if (mode) chooseMode(mode);
  else if (continent) {
    choice.continent = continent;
    nav.go('difficulty');
  } else if (difficulty) {
    choice.difficulty = difficulty;
    startGame();
  } else if (answer) submitAnswer(answer);
});

document.addEventListener('keydown', (event) => {
  if (nav.current !== 'game' || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  if (document.querySelector('dialog[open]')) return;
  if (/^[1-4]$/.test(event.key)) $('answers').children[event.key - 1]?.click();
  if (event.key === 'Escape') {
    event.preventDefault(); // otherwise the same key press closes the dialog it opens
    askToQuit();
  }
});

$('next').addEventListener('click', nextQuestion);
$('quit').addEventListener('click', askToQuit);
$('play-again').addEventListener('click', () => {
  const { mode, continent, difficulty } = lastResult;
  choice = { mode, continent, difficulty };
  startGame({ replace: true });
});
$('quick-sound').addEventListener('click', () => {
  const { gameSounds, buttonSounds } = store.settings;
  store.saveSettings(gameSounds || buttonSounds ? { gameSounds: false, buttonSounds: false } : { gameSounds: true });
  renderSettings();
});
for (const key of Object.keys(store.settings)) {
  $(`set-${key}`).addEventListener('change', (event) => {
    store.saveSettings({ [key]: event.target.checked });
    renderSettings();
    if (event.target.checked) sound.play(key === 'buttonSounds' ? 'button' : 'correct');
  });
}
$('reset').addEventListener('click', async () => {
  if (!(await ask($('reset-dialog')))) return;
  store.resetStats();
  toast('<span>הסטטיסטיקה אופסה</span>');
});

/* ---------- Start ---------- */

async function loadCountries() {
  $('retry').hidden = true;
  $('loading-text').textContent = 'טוענים את המפה…';
  try {
    const response = await fetch('data/countries.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    countries = await response.json();
  } catch {
    $('loading-text').textContent = 'לא הצלחנו לטעון את המשחק. בדקו את החיבור לאינטרנט.';
    $('retry').hidden = false;
    return;
  }
  $('menu-modes').innerHTML = views.menuModes();
  $('mode-list').innerHTML = views.modeList();
  $('continent-list').innerHTML = views.continentList(countries);
  $('difficulty-list').innerHTML = views.difficultyList();
  nav.go('menu', { replace: true });
}

$('retry').addEventListener('click', loadCountries);
$('offline-status').textContent = 'משחק ללא אינטרנט עדיין לא זמין בדפדפן הזה.';
loadCountries();
setupPwa({
  onOfflineReady: () => {
    $('offline-status').textContent = 'המשחק שמור במכשיר ואפשר לשחק גם בלי אינטרנט.';
  },
  onUpdateReady: (apply) => {
    applyUpdate = apply;
    if (nav.current === 'menu') offerUpdate();
  },
  onInstallable: (prompt) => {
    $('install').hidden = !prompt;
    $('install').onclick = prompt;
  },
});
