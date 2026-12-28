# מסביב לעולם – אתגר המדינות והבירות

A Hebrew (RTL) geography quiz for phone, tablet and desktop: 194 countries, five
game modes, three levels, local statistics and offline play. Plain HTML, CSS and
JavaScript modules, with no runtime dependencies and no backend.

**Play:** https://ger2255.github.io/world-capitals/

## Run

Needs Node.js 20 or later.

```sh
npm start              # http://localhost:8080
npm start -- 9000      # another port
npm start -- --lan     # also reachable from a phone on the same network
```

Any static server works. Opening `index.html` by double click does not, because
browsers block JavaScript modules on `file://`. Offline mode and installation need
HTTPS or `localhost`, so they are not available through `--lan`.

## Test

```sh
npm test               # data validation + unit tests, nothing to install
npm install            # once, for the browser tests
npm run test:e2e       # uses the installed Google Chrome
```

`BROWSER=firefox` or `BROWSER=webkit` runs the browser tests in Playwright's builds
(`npx playwright-core install firefox webkit`). `SHOTS=<folder>` saves screenshots.

## Deploy

```sh
npm run build
```

Upload the contents of `dist/` to any static host with HTTPS: Netlify, Cloudflare
Pages, GitHub Pages, or an ordinary web server. No build command or server settings
are needed on the host. All paths are relative, so a subfolder also works.

This repository deploys itself: every push to `main` runs the tests and publishes
`dist/` to GitHub Pages (`.github/workflows/pages.yml`).

After changing any file run `npm run precache` (the build does this too). It updates
the file list and version in `service-worker.js`; `npm test` fails if it was forgotten.
Players then see an update notice on the main menu, never during a game.

## Structure

```text
index.html             all screens and dialogs
manifest.json          PWA manifest
service-worker.js      offline cache (list and version are generated)
css/style.css          visual design, phone first
css/responsive.css     small phones, landscape, tablet, desktop
js/config.js           modes, levels, continents
js/questions.js        question pools, options, no-repeat logic
js/game-engine.js      one game: states, timer, results (no DOM)
js/scoring.js          points and streak bonuses
js/achievements.js     achievement rules
js/storage.js          localStorage with validation
js/navigation.js       screens and the browser back button
js/views.js            HTML builders
js/sound.js            synthesised sounds (so there is no assets/sounds folder)
js/pwa.js              service worker registration, updates, install
js/app.js              connects everything
data/countries.json    the database
assets/                flags, icons, Rubik font
tools/                 server, data validation, precache, build
tests/                 unit and browser tests
```

## Game rules worth knowing

- 10 points per correct answer. Reaching 3 in a row adds 5, reaching 5 in a row adds
  10, each once per streak. A perfect 10-question game is 115 points.
- Every answer counts in the statistics immediately. A game counts, and can set a
  record, only when it is completed.
- In the 60-second mode the next question appears by itself after a short pause.
- Small regions borrow countries from a neighbouring level when needed. Oceania and
  South America are therefore similar at different levels.

## Data

The database holds the 193 UN members and Vatican City. Extra fields beyond the
required ones: `difficulty` (1–3), `capital_quiz`, `flag_quiz`, `note_he`, and
`similar_flags` (never offered as options for each other, for example Chad and Romania).

- **Capitals not asked, disputed or in transition:** Bolivia, South Africa, Eswatini,
  Sri Lanka, Indonesia, Equatorial Guinea, Yemen, Nauru. The note explains each.
- **Capitals not asked, name gives the answer away:** Andorra, Luxembourg, Monaco,
  San Marino, Vatican City, Kuwait, Singapore, Djibouti, Guinea-Bissau, São Tomé and
  Príncipe, Guatemala, Mexico, Panama.
- **Flag not asked:** Afghanistan, where two flags are in use.
- **Editorial choices to review:** Jerusalem is asked as Israel's capital, with a note
  that its international status is disputed. Kosovo, Taiwan and the Palestinian
  territories are not included. This is an editorial choice, not a consequence of UN
  membership: Vatican City is included although the Holy See, like Palestine, is a UN
  non-member observer state. The instructions screen tells players about the selection.
- Countries on two continents appear once: Russia and Cyprus in Europe; Turkey,
  Kazakhstan and the Caucasus in Asia; Egypt in Africa.

## Known limitations

- This is a trial version. The footer links to the full notice (`#screen-notice`).
- Flags are drawn in one 4:3 format, so proportions differ from some official flags.
- The facts were compared by hand with English Wikipedia in December 2026 (a few also with
  other sources). There is no automatic check, and records such as "largest" can change.
- Statistics stay in one browser and are lost if its site data is cleared.

## Credits

Flags: [flag-icons](https://github.com/lipis/flag-icons), MIT. Font: Rubik, SIL OFL 1.1.
Licence texts are next to the files.
