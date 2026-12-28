import { MODES, SESSION_LENGTH, TIMED_SECONDS } from './config.js';
import { QuestionGenerator } from './questions.js';
import { scoreAnswer, accuracy } from './scoring.js';

const TICK_MS = 100;

/**
 * One game from first question to results. No DOM access: the interface reads
 * the state and listens through the callbacks. Clock and timers can be injected.
 *
 * States: ready -> question <-> feedback -> finished | aborted
 */
export class GameSession {
  constructor({
    countries,
    mode,
    difficulty,
    continent = null,
    rng = Math.random,
    now = () => performance.now(),
    setTimer = (fn, ms) => setInterval(fn, ms),
    clearTimer = (id) => clearInterval(id),
    onTick = () => {},
    onFinish = () => {},
  }) {
    this.mode = MODES[mode];
    if (!this.mode) throw new Error(`Unknown mode: ${mode}`);
    this.difficulty = difficulty;
    this.continent = this.mode.needsContinent ? continent : null;
    this.generator = new QuestionGenerator({
      countries,
      types: this.mode.types,
      difficulty,
      continent: this.continent,
      rng,
    });
    Object.assign(this, { now, setTimer, clearTimer, onTick, onFinish });

    this.state = 'ready';
    this.question = null;
    this.answered = 0;
    this.correct = 0;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.mistakes = [];
    this.timerId = null;
    this.deadline = null;
  }

  get isTimed() {
    return Boolean(this.mode.timed);
  }

  get isActive() {
    return this.state === 'question' || this.state === 'feedback';
  }

  get totalQuestions() {
    return this.isTimed ? null : SESSION_LENGTH;
  }

  get isLastQuestion() {
    return !this.isTimed && this.answered >= SESSION_LENGTH;
  }

  get remainingMs() {
    return this.deadline === null ? 0 : Math.max(0, this.deadline - this.now());
  }

  start() {
    if (this.state !== 'ready') return;
    this.state = 'question';
    this.question = this.generator.next();
    if (this.isTimed) {
      this.deadline = this.now() + TIMED_SECONDS * 1000;
      this.timerId = this.setTimer(() => this.tick(), TICK_MS);
    }
  }

  tick() {
    if (!this.isActive || !this.isTimed) return;
    this.onTick(this.remainingMs);
    if (this.remainingMs <= 0) this.finish();
  }

  /** Returns the outcome, or null when the answer is not accepted. */
  answer(optionId) {
    if (this.state !== 'question') return null;
    if (this.isTimed && this.remainingMs <= 0) {
      this.finish();
      return null;
    }
    if (!this.question.options.some((o) => o.id === optionId)) return null;

    this.state = 'feedback';
    const isCorrect = optionId === this.question.correctId;
    const result = scoreAnswer(isCorrect, this.streak);
    this.answered += 1;
    this.correct += isCorrect ? 1 : 0;
    this.score += result.points;
    this.streak = result.streak;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    if (!isCorrect) this.mistakes.push(this.question);
    return { isCorrect, selectedId: optionId, question: this.question, ...result };
  }

  /** Moves on after feedback. Returns the next question, or null at the end. */
  next() {
    if (this.state !== 'feedback') return null;
    if (this.isLastQuestion || (this.isTimed && this.remainingMs <= 0)) {
      this.finish();
      return null;
    }
    this.question = this.generator.next();
    this.state = 'question';
    return this.question;
  }

  finish() {
    if (!this.isActive) return;
    this.state = 'finished';
    this.stopTimer();
    this.onFinish(this.summary());
  }

  /** Leaves without results (player went back to the menu). */
  abort() {
    if (this.isActive) this.state = 'aborted';
    this.stopTimer();
  }

  stopTimer() {
    if (this.timerId !== null) this.clearTimer(this.timerId);
    this.timerId = null;
  }

  summary() {
    return {
      mode: this.mode.id,
      difficulty: this.difficulty,
      continent: this.continent,
      timed: this.isTimed,
      answered: this.answered,
      correct: this.correct,
      incorrect: this.answered - this.correct,
      accuracy: accuracy(this.correct, this.answered),
      score: this.score,
      bestStreak: this.bestStreak,
      mistakes: this.mistakes,
    };
  }
}
