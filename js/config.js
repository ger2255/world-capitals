/** Static definitions shared by the engine and the interface. */

export const QUESTION_TYPES = Object.freeze({
  CAPITAL: 'capital', // country shown, pick its capital
  COUNTRY: 'country', // capital shown, pick its country
  FLAG: 'flag', // flag shown, pick its country
});

const ALL_TYPES = Object.values(QUESTION_TYPES);

export const CONTINENTS = Object.freeze([
  'אירופה',
  'אסיה',
  'אפריקה',
  'צפון אמריקה',
  'דרום אמריקה',
  'אוקיאניה',
]);

export const SESSION_LENGTH = 10;
export const TIMED_SECONDS = 60;

export const MODES = Object.freeze({
  capital: {
    id: 'capital',
    icon: 'capital',
    title: 'איזו עיר היא הבירה?',
    short: 'רואים מדינה, בוחרים את עיר הבירה',
    details: '10 שאלות, בלי הגבלת זמן',
    types: [QUESTION_TYPES.CAPITAL],
  },
  country: {
    id: 'country',
    icon: 'pin',
    title: 'לאיזו מדינה שייכת הבירה?',
    short: 'רואים עיר בירה, בוחרים את המדינה',
    details: '10 שאלות, בלי הגבלת זמן',
    types: [QUESTION_TYPES.COUNTRY],
  },
  flag: {
    id: 'flag',
    icon: 'flag',
    title: 'זהה את הדגל',
    short: 'רואים דגל, בוחרים את המדינה',
    details: '10 שאלות, בלי הגבלת זמן',
    types: [QUESTION_TYPES.FLAG],
  },
  continent: {
    id: 'continent',
    icon: 'map',
    title: 'אתגר היבשות',
    short: 'בוחרים יבשת ועונים רק עליה',
    details: '10 שאלות מעורבות: בירות, מדינות ודגלים',
    types: ALL_TYPES,
    needsContinent: true,
  },
  timed: {
    id: 'timed',
    icon: 'clock',
    title: 'אתגר 60 שניות',
    short: 'כמה שיותר תשובות נכונות בדקה',
    details: 'שאלות מעורבות, השעון לא עוצר',
    types: ALL_TYPES,
    timed: true,
  },
});

/** weights[tier] = relative chance that a country of this tier is asked about. */
export const DIFFICULTIES = Object.freeze({
  easy: {
    id: 'easy',
    title: 'קל',
    audience: 'מתחילים',
    text: 'מדינות, בירות ודגלים מוכרים',
    weights: { 1: 1 },
  },
  medium: {
    id: 'medium',
    title: 'בינוני',
    audience: 'מתקדמים',
    text: 'מבחר רחב יותר, כולל בירות מוכרות פחות',
    weights: { 1: 1, 2: 3 },
  },
  hard: {
    id: 'hard',
    title: 'קשה',
    audience: 'מומחים',
    text: 'מדינות קטנות, רחוקות ומאתגרות',
    weights: { 2: 1, 3: 3 },
  },
});
