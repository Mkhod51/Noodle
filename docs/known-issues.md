# Known issues

A review of the code at version 1.10, lectures included. Lectures have been tried against a made-up Echo360 page, not a real one. Names of files and functions are given so each point can be checked. Remove a point once it is fixed.

## Strengths

- Logic is separated from screens and takes its dependencies as arguments, so most of it is tested without Electron.
- Saving is careful: temporary file, rename, backup.
- The page has no internet and no Node. Keys never reach it.
- Downloads are resumable and checked by SHA-256. The engine release is pinned.
- Third-party pages get no preload, an allowlist and no downloads.
- The rule that recordings stay on the Mac is enforced in the main process, and tested.
- Few dependencies and no build step.

## Worth fixing

**1. Running from source uses the real progress file.**
Evidence: `app/main.cjs` changes `userData` only when `NOODLE_DATA` is set, and `productName` gives a source run the same folder as the installed app.
Why it matters: an agent trying a change on the student's Mac can alter real ticks and places.
Fix: when not packaged and `NOODLE_DATA` is unset, use a separate folder.

**2. The card page gets the whole of `window.noodle`.**
Evidence: `createLecturePlayer()` gives it `preload.cjs`. `ai:key`, `model:get`, and `model:remove` answer either page.
Why it matters: low, as it only loads our page, and it can neither save nor ask a company.
Fix: a smaller preload for the card.

**3. The next lecture always starts with the card closed.**
Evidence: `open()` in `lectures.cjs` sets `open: false` each time. Its size and place are kept, whether it was open is not.
Why it matters: moving on with the card open means opening it again.
Fix: remember `open` for the run, if the student wants that.

## Duplicated or confusing

- **Two searches for course files.** `app/main/assets.cjs` takes the first folder with files in it and follows `NOODLE_DATA`. `scripts/lib/assets.js` takes the first that exists and always looks in the Mac's usual folder. A mistyped `NOODLE_ASSETS` makes `check`, `page` and `new-module` quietly use another folder, while `scripts/lectures.js` uses the typed one.
- **The lesson address rule is written three times**: `canOpen()` in `lecture-links.cjs`, `lessonLink()` in `check-modules.js`, `LESSON` in `scripts/lib/lectures.js`.
- **Two `tutor` objects.** `main.js` and `card.js` each build one for `askBox`. A new method it needs goes in both.
- **The same stream loop twice**: `ask()` in `online.cjs` and in `engine.cjs`.
- **The same hash twice**: `mix()` in `quiz.js` and `scramble()` in `suggest.js`.
- **`views/module.js` loads all modules and lectures when imported**, apart from the load in `main.js`.
- **`goal` in module files is never shown.** No code in `app/` reads it.
- **The dark background colour is typed into** `main.cjs` and `lectures.cjs`, apart from `themes.css`.

## Missing tests

| Not tested | Why it matters |
| --- | --- |
| `app/main.cjs`: `handleLectures()` sender lists, the `store:set` rule, `serve()` | The security checks are here |
| `preload.cjs` against the handlers' channel names | A typo only shows when pressed |
| `lectures.cjs`: `now()`, fetching the transcript, `dragCard()`, fullscreen, `reload()` | `now()` is what the assistant sees, and only its parsers are tested |
| `card.js` (`restore()`, `keep()`, dragging), `views/lecture.js`, `model.js` | Only tried by hand |
| `createListener()` in `listen.js` | The order of starting, stopping and the last words, and the time limits on each |
| `app/js/views/`, `pane.js` scroll keeping, `pdf.js` | Most of the app's behaviour. A small smoke test that opens each screen would catch crashes. |
| `install.sh`, `build-mac.js` | Run only by hand, on a Mac |

GitHub runs `npm test` on every push to main and every pull request (`.github/workflows/test.yml`). It does not build or open the app.

## Smaller risks

- `install.sh` checks that the downloaded app's ad-hoc signature is intact, not who made it. It trusts the GitHub release.
- The lecture allowlist covers the page itself and its redirects, not frames or requests inside it.
- `lectures.json` depends on Echo360 addresses, and the transcript on an interface Echo360 does not document. Expect either to change.
- The character budget in `lecture-context.js` assumes at least 2.5 characters a token. It has not been measured on the real model with dense maths.
