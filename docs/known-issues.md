# Known issues

A review of the code at version 1.9 with the lecture player's main-process half. The lecture screen and card were not reviewed. Names of files and functions are given so each point can be checked. Remove a point once it is fixed.

## Strengths

- Logic is separated from screens and takes its dependencies as arguments, so most of it is tested without Electron.
- Saving is careful: temporary file, rename, backup.
- The page has no internet and no Node. Keys never reach it.
- Downloads are resumable and checked by SHA-256. The engine release is pinned.
- Third-party pages get no preload, an allowlist and no downloads.
- Few dependencies and no build step.

## Matters most

**1. Nothing in the main process keeps lecture material off online companies.**
Evidence: `handleAssistant()` in `app/main.cjs`. `ai:ask` takes `who` and `body` from any page and forwards them. `lectureNow()` hands the transcript and picture to the card page, which could send them anywhere `ai:ask` goes.
Why it matters: the rule rests on card code alone. One wrong line, or reusing `tutor.who()` there, sends a recording to a company.
Fix: in `ai:ask`, when the sender is the card (`lectures.from(e.sender)`), allow only `who === 'mac'`. Test it.

**2. Two pages asking at once would clash, because request ids are not unique between pages.**
Evidence: `connect()` in `app/js/chat.js` counts from 1 in each page. `running` in `online.cjs` and `engine.cjs` is keyed by that number alone. A second ask with the same id replaces the first's entry: `stop(id)` then stops only the second, and either one finishing removes the entry. In the engine, an emptied `running` also starts the idle timer while a reply is still being written.
Why it matters: the card is a second page. It applies as soon as it asks through `connect()`.
Fix: key by `` `${e.sender.id}:${id}` `` in `app/main.cjs`.

**3. A reply keeps running after its page has gone.**
Evidence: the `ai:ask` handler only skips sending text when `e.sender.isDestroyed()`. Nothing calls `stop`. Closing a lecture destroys the card view (`close()` in `lectures.cjs`), and a reload of the main page is the same.
Why it matters: the Mac's model keeps working for nothing, and as it takes one request at a time (`-np 1`) the next question waits behind it and can time out. Online, it keeps spending.
Fix: on the sender's `destroyed`, call `engine.stop` and `online.stop` for its ids.

**4. Question ids are not checked for repeats.**
Evidence: `problems()` in `scripts/check-modules.js` calls `unique()` for topics and subtopics only. Adding a question twice to a module gives no problem. `docs/adding-a-module.md` says repeated ids are found.
Why it matters: the id keys ticks (`progress.json`) and the question's text file. The current modules have no repeats.
Fix: a second set of question ids per module in `problems()`, with a test.

**5. New course files are not seen until a restart.**
Evidence: `courseText()` in `app/js/course.js` keeps every successful read, and `open()` in `app/js/pdf.js` keeps every PDF. `install()` in `main.js` clears neither.
Why it matters: after "Check for new files" says "Up to date", corrected answers, quizzes, lectures and PDFs still show the old version. Missing files are retried, changed ones are not.
Fix: empty both caches after a successful pull, or reload the page.

## Worth fixing

**6. A damaged `progress.json` with no good backup is replaced.**
Evidence: `createStore()` in `store.cjs` starts from `{}` when both reads fail, and the next `flush()` renames over the damaged file. Confirmed with a test file.
Why it matters: rare, but it is the student's only copy, and it might have been repairable.
Fix: when the file exists but does not parse, rename it aside before the first write, and say so.

**7. Running from source uses the real progress file.**
Evidence: `app/main.cjs` changes `userData` only when `NOODLE_DATA` is set, and `productName` gives a source run the same folder as the installed app.
Why it matters: an agent trying a change on the student's Mac can alter real ticks and places.
Fix: when not packaged and `NOODLE_DATA` is unset, use a separate folder.

**8. The default card position reaches into the player's controls.**
Evidence: `START` in `lecture-card.cjs` puts the card and pill 62px above the bottom. The design asks for 84px, and the controls were measured at about 77px.
Why it matters: the pill can cover part of a control until moved.
Fix: `y: 84`, and update the expected numbers in `test/lectures-main.test.js`.

**9. A failure at startup leaves a blank window.**
Evidence: `app/js/main.js` uses top-level `await` with no `catch`. A module file with a syntax error rejects `loadModules()`.
Why it matters: no message, and nothing to press.
Fix: catch and show the error.

**10. The card page gets the whole of `window.noodle`.**
Evidence: `createLecturePlayer()` gives it `preload.cjs`. Only `lecture:*` handlers check the sender.
Why it matters: low today, as it only loads our page. But it can save any key, so see 11.
Fix: a smaller preload for the card, or sender checks on `store:set`, `ai:key` and `model:*`.

**11. Two pages writing one key would overwrite each other.** <!-- check -->
Evidence: `store:set` replaces a whole key, and each page keeps its own copy from `load()`. `createSettings()` saves the whole `settings` object.
Why it matters: only if the card saves `settings`; it would undo changes made in the main page since it loaded.
Fix: the card should only read, or the main process should merge.

**12. The card does not hear the model's status.**
Evidence: `onChange` in `createAssistant()` sends `model:status` to `win.webContents` only. Menu commands go there only too.
Why it matters: the card cannot show a download's progress or react to it.
Fix: send to the card too, if it needs it.

**13. Following a link to another lesson keeps the old title.**
Evidence: `arrive()` in `lectures.cjs` takes the new lesson's id but leaves `lecture.title`.
Why it matters: the card names one lecture while its transcript and picture are another's.
Fix: clear or replace the title when the lesson changes.

**14. A lesson page that answers 404 or 403 counts as ready.**
Evidence: `arrive()` in `lectures.cjs` fails only on `code >= 500`.
Why it matters: the card appears over an error page.
Fix: treat 400 and up as `failed`, after checking how Echo360 answers when signed out.

**15. A pin past the fiftieth does nothing.**
Evidence: `createRefs().add` in `refs.js` appends, then keeps the first 50.
Why it matters: rare, and silent.
Fix: drop the oldest, or say the list is full.

## Duplicated or confusing

- **Two searches for course files.** `app/main/assets.cjs` takes the first folder with files in it and follows `NOODLE_DATA`. `scripts/lib/assets.js` takes the first that exists and always looks in the Mac's usual folder. A mistyped `NOODLE_ASSETS` makes `check`, `page` and `new-module` quietly use another folder, while `scripts/lectures.js` uses the typed one.
- **The lesson address rule is written three times**: `canOpen()` in `lecture-links.cjs`, `lessonLink()` in `check-modules.js`, `LESSON` in `scripts/lib/lectures.js`.
- **The same stream loop twice**: `ask()` in `online.cjs` and in `engine.cjs`.
- **The same hash twice**: `mix()` in `quiz.js` and `scramble()` in `suggest.js`.
- **`views/module.js` loads all modules and lectures when imported**, apart from the load in `main.js`.
- **`goal` in module files is never shown.** No code in `app/` reads it.
- **The dark background colour is typed into** `main.cjs` and `lectures.cjs`, apart from `themes.css`.

## Missing tests

| Not tested | Why it matters |
| --- | --- |
| `app/main.cjs`: `ai:ask` routing, `handleLectures()` sender lists, `serve()` | The security checks are here |
| `preload.cjs` against the handlers' channel names | A typo only shows when pressed |
| `lectures.cjs`: `now()`, fetching the transcript, `dragCard()`, `setCard()`, fullscreen, `reload()` | `test/lectures-main.test.js` covers opening, sign-in, failures, links and closing only |
| `app/js/views/`, `pane.js` scroll keeping, `pdf.js` | Most of the app's behaviour. A small smoke test that opens each screen would catch crashes. |
| Question ids in `check-modules.js` | See 4 |
| `install.sh`, `build-mac.js` | Run only by hand, on a Mac |

There is no CI, so tests run only when someone runs them.

## Smaller risks

- `install.sh` checks that the downloaded app's ad-hoc signature is intact, not who made it. It trusts the GitHub release.
- The lecture allowlist covers the page itself and its redirects, not frames or requests inside it.
- `lectures.json` depends on Echo360 addresses, and the transcript on an interface Echo360 does not document. Expect either to change.
